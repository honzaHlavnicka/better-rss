import { and, asc, cosineDistance, desc, eq, gte, inArray, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  articles,
  pipelineRuns,
  sourceHealth,
  storyClusters,
  type PipelineRunDetails,
} from "@/db/schema";
import type { StoryCategory } from "@/lib/constants";
import {
  loadSourcesConfig,
  fetchSourceItems,
  fetchArticleInvertedPyramidExcerpt,
  matchesJunkUrlFilter,
  type RawFeedItem,
} from "@/lib/sources";
import {
  TokenUsageTracker,
  generateEmbedding,
  generateEmbeddingsBatch,
  generateStructuredJson,
  getModelConfig,
  getProviderKind,
} from "@/lib/ai/client";
import {
  CLUSTER_JUDGE_JSON_SCHEMA,
  CLUSTER_JUDGE_SYSTEM_PROMPT,
  REWRITE_B2_JSON_SCHEMA,
  REWRITE_B2_SYSTEM_PROMPT,
  SYNTHESIZE_D_JSON_SCHEMA,
  SYNTHESIZE_D_SYSTEM_PROMPT,
  TRIAGE_B1_JSON_SCHEMA,
  TRIAGE_B1_SYSTEM_PROMPT,
  clusterJudgeBatchSchema,
  rewriteB2BatchSchema,
  synthesizeDSchema,
  triageB1BatchSchema,
  type RewriteB2Item,
  type TriageB1Item,
} from "@/lib/ai/prompts";
import {
  blendAndNormalizeEmbeddings,
  canSkipB2ForCleanCzech,
  cosineSimilarity,
  extractFirstSentence,
  selectBestArticleId,
} from "./scoring";

export interface PipelineRunSummary {
  runId: string;
  status: "COMPLETED" | "FAILED" | "SKIPPED_LOCKED";
  durationMs: number;
  sourcesChecked: number;
  sourceErrors: Array<{ sourceId: string; error: string }>;
  fetchedCount: number;
  newArticlesCount: number;
  urlFilteredCount: number;
  b2SkippedCleanCs: number;
  publishedCount: number;
  junkCount: number;
  clustersCreated: number;
  clustersUpdated: number;
  clustersSynthesized: number;
  grayZoneEvaluated: number;
  grayZoneMerged: number;
  estimatedCostUsd: number;
  tokenUsage: ReturnType<TokenUsageTracker["getTotals"]>;
}

declare global {
  var __pipelineRunning: boolean | undefined;
  var __activePipelineRunId: string | undefined;
}

export const PIPELINE_CONSTANTS = {
  AUTO_MERGE_THRESHOLD: 0.8,
  GRAY_ZONE_THRESHOLD: 0.64,
  HIGH_SIMILARITY_SKIP_SYNTHESIS: 0.92,
  CLUSTER_WINDOW_DAYS: 14,
  DEFAULT_MAX_NEW_ARTICLES: 160,
  TRIAGE_CHUNK_SIZE: 25,
  REWRITE_CHUNK_SIZE: 9,
  JUDGE_CHUNK_SIZE: 25,
  REWRITE_CONCURRENCY_OPENAI: 3,
  REWRITE_CONCURRENCY_GEMINI: 1,
  SCRAPE_CONCURRENCY: 5,
  TRUNCATE_NORMAL_CHARS: 2000,
  TRUNCATE_CLICKBAIT_CHARS: 3500,
} as const;

export function getAutoMergeThreshold(): number {
  const parsed = Number(process.env.PIPELINE_CLUSTER_THRESHOLD);
  if (Number.isFinite(parsed) && parsed >= 0.7 && parsed <= 0.98) {
    return parsed;
  }
  return PIPELINE_CONSTANTS.AUTO_MERGE_THRESHOLD;
}

export function getGrayZoneThreshold(): number {
  const parsed = Number(process.env.PIPELINE_GRAY_ZONE_THRESHOLD);
  if (Number.isFinite(parsed) && parsed >= 0.5 && parsed < getAutoMergeThreshold()) {
    return parsed;
  }
  return PIPELINE_CONSTANTS.GRAY_ZONE_THRESHOLD;
}

export function getMaxArticlesPerRun(): number {
  const parsed = Number(process.env.PIPELINE_MAX_ARTICLES_PER_RUN);
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.floor(parsed);
  }
  return PIPELINE_CONSTANTS.DEFAULT_MAX_NEW_ARTICLES;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let index = 0;
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (index < items.length) {
        const current = items[index++];
        await worker(current);
      }
    }
  );
  await Promise.all(runners);
}

function formatStoredSummary(headlineCs: string, perexCs: string): string {
  return `Nadpis: ${headlineCs.trim()}\nPerex: ${perexCs.trim()}`;
}

function buildEmbeddingText(headlineCs: string, perexCs: string): string {
  const firstSentence = extractFirstSentence(perexCs);
  return `${headlineCs.trim()}\n${firstSentence}`.trim();
}

async function updateRunProgress(
  runId: string,
  stage: string,
  progressText: string
): Promise<void> {
  try {
    await db
      .update(pipelineRuns)
      .set({ stage, progressText })
      .where(eq(pipelineRuns.id, runId));
  } catch {
    // Non-fatal progress update
  }
}

interface CandidateClusterMatch {
  id: string;
  headlineCs: string;
  category: string;
  latestPublishedAt: string;
  embedding: number[];
  similarity: number;
  isVirtual: boolean;
}

/**
 * Find up to 3 closest existing StoryClusters updated within the last 14 days
 * with cosine similarity >= minThreshold.
 */
async function findCandidateClustersInWindow(
  embedding: number[],
  minThreshold: number,
  limit = 3
): Promise<CandidateClusterMatch[]> {
  const windowStart = new Date(
    Date.now() - PIPELINE_CONSTANTS.CLUSTER_WINDOW_DAYS * 24 * 60 * 60 * 1000
  );
  const distanceExpr = cosineDistance(storyClusters.embedding, embedding);
  const maxDistance = 1 - minThreshold;

  const matches = await db
    .select({
      id: storyClusters.id,
      headlineCs: storyClusters.headlineCs,
      category: storyClusters.category,
      latestPublishedAt: storyClusters.latestPublishedAt,
      embedding: storyClusters.embedding,
      distance: distanceExpr,
    })
    .from(storyClusters)
    .where(
      and(
        gte(storyClusters.updatedAt, windowStart),
        sql`${distanceExpr} <= ${maxDistance}`
      )
    )
    .orderBy(asc(distanceExpr))
    .limit(limit);

  return matches.map((m) => ({
    id: m.id,
    headlineCs: m.headlineCs,
    category: m.category,
    latestPublishedAt: m.latestPublishedAt.toISOString(),
    embedding: m.embedding,
    similarity: 1 - Number(m.distance),
    isVirtual: false,
  }));
}

/**
 * Deterministically recompute StoryCluster.bestArticleId, imageUrl,
 * firstPublishedAt, and latestPublishedAt from all published articles in the cluster.
 */
async function refreshClusterMetadata(clusterId: string): Promise<void> {
  const clusterArticles = await db
    .select({
      id: articles.id,
      sourcePriority: articles.sourcePriority,
      informationDensityScore: articles.informationDensityScore,
      language: articles.language,
      publishedAt: articles.publishedAt,
      imageUrl: articles.imageUrl,
    })
    .from(articles)
    .where(
      and(eq(articles.clusterId, clusterId), eq(articles.status, "PUBLISHED"))
    );

  if (clusterArticles.length === 0) return;

  const bestArticleId = selectBestArticleId(clusterArticles);

  const bestArt = clusterArticles.find((a) => a.id === bestArticleId);
  let chosenImageUrl = bestArt?.imageUrl ?? null;
  if (!chosenImageUrl) {
    const byPriority = [...clusterArticles].sort(
      (a, b) => b.sourcePriority - a.sourcePriority
    );
    chosenImageUrl =
      byPriority.find((a) => Boolean(a.imageUrl))?.imageUrl ?? null;
  }

  let firstPub = clusterArticles[0].publishedAt;
  let latestPub = clusterArticles[0].publishedAt;
  for (const a of clusterArticles) {
    if (a.publishedAt.getTime() < firstPub.getTime()) firstPub = a.publishedAt;
    if (a.publishedAt.getTime() > latestPub.getTime()) latestPub = a.publishedAt;
  }

  await db
    .update(storyClusters)
    .set({
      bestArticleId,
      imageUrl: chosenImageUrl,
      firstPublishedAt: firstPub,
      latestPublishedAt: latestPub,
    })
    .where(eq(storyClusters.id, clusterId));
}

/**
 * Krok D: Conditional synthesis for merged clusters with >= 2 published articles.
 * Feeds directly headlineCs + perexCs (no facts_cs).
 */
async function synthesizeCluster(
  clusterId: string,
  tracker: TokenUsageTracker
): Promise<{ clusterId: string; embedText: string } | null> {
  const { rewriteModel } = getModelConfig();

  const clusterArticles = await db
    .select({
      id: articles.id,
      sourceName: articles.sourceName,
      sourcePriority: articles.sourcePriority,
      informationDensityScore: articles.informationDensityScore,
      originalTitle: articles.originalTitle,
      extractedFacts: articles.extractedFacts,
    })
    .from(articles)
    .where(
      and(eq(articles.clusterId, clusterId), eq(articles.status, "PUBLISHED"))
    )
    .orderBy(desc(articles.sourcePriority), desc(articles.fetchedAt));

  if (clusterArticles.length < 2) return null;

  const [existingCluster] = await db
    .select({
      category: storyClusters.category,
    })
    .from(storyClusters)
    .where(eq(storyClusters.id, clusterId))
    .limit(1);

  const payload = clusterArticles
    .map(
      (a, i) =>
        `Zdroj ${i + 1}: ${a.sourceName} (priorita ${a.sourcePriority}/10, hustota ${a.informationDensityScore ?? 5}/10)\n${a.extractedFacts ?? a.originalTitle}`
    )
    .join("\n\n---\n\n");

  const synthesized = await generateStructuredJson({
    stage: "synthesizeD",
    model: rewriteModel,
    systemPrompt: SYNTHESIZE_D_SYSTEM_PROMPT,
    userPrompt: `Sjednoť tyto zdroje do jednoho českého nadpisu a perexu:\n\n${payload}`,
    schema: synthesizeDSchema,
    jsonSchema: SYNTHESIZE_D_JSON_SCHEMA,
    tracker,
  });

  const finalCategory: string =
    existingCluster?.category === "Praha 6 & Praha"
      ? "Praha 6 & Praha"
      : synthesized.category;

  const headlineCs = synthesized.headline_cs.trim();
  const perexCs = synthesized.perex_cs.trim();

  await db
    .update(storyClusters)
    .set({
      headlineCs,
      perexCs,
      category: finalCategory,
      updatedAt: new Date(),
    })
    .where(eq(storyClusters.id, clusterId));

  return {
    clusterId,
    embedText: buildEmbeddingText(headlineCs, perexCs),
  };
}

interface SourceRunDelta {
  success: boolean;
  error: string | null;
  fetched: number;
  published: number;
  junk: number;
}

async function flushSourceHealthDeltas(
  deltas: Map<string, SourceRunDelta>
): Promise<void> {
  const now = new Date();
  for (const [sourceId, delta] of deltas.entries()) {
    try {
      if (delta.success) {
        await db
          .insert(sourceHealth)
          .values({
            sourceId,
            lastAttemptAt: now,
            lastSuccessAt: now,
            consecutiveFailures: 0,
            lastError: null,
            totalFetched: delta.fetched,
            totalPublished: delta.published,
            totalJunk: delta.junk,
            totalErrors: 0,
          })
          .onConflictDoUpdate({
            target: sourceHealth.sourceId,
            set: {
              lastAttemptAt: now,
              lastSuccessAt: now,
              consecutiveFailures: 0,
              lastError: null,
              totalFetched: sql`${sourceHealth.totalFetched} + ${delta.fetched}`,
              totalPublished: sql`${sourceHealth.totalPublished} + ${delta.published}`,
              totalJunk: sql`${sourceHealth.totalJunk} + ${delta.junk}`,
            },
          });
      } else {
        await db
          .insert(sourceHealth)
          .values({
            sourceId,
            lastAttemptAt: now,
            lastSuccessAt: null,
            consecutiveFailures: 1,
            lastError: delta.error,
            totalFetched: 0,
            totalPublished: 0,
            totalJunk: 0,
            totalErrors: 1,
          })
          .onConflictDoUpdate({
            target: sourceHealth.sourceId,
            set: {
              lastAttemptAt: now,
              consecutiveFailures: sql`${sourceHealth.consecutiveFailures} + 1`,
              lastError: delta.error,
              totalErrors: sql`${sourceHealth.totalErrors} + 1`,
            },
          });
      }
    } catch (err) {
      console.warn(
        `[pipeline] Failed updating source_health for ${sourceId}:`,
        err
      );
    }
  }
}

const STALE_RUN_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * Mark orphaned RUNNING rows in pipeline_runs as FAILED so the UI never polls
 * indefinitely after a container restart or unhandled crash.
 */
export async function cleanupStaleRunningRuns(): Promise<number> {
  const now = new Date();
  const staleCutoff = new Date(now.getTime() - STALE_RUN_TIMEOUT_MS);
  const msg = "Běh byl přerušen restartem serveru nebo vypršením času.";

  try {
    const condition =
      global.__pipelineRunning && global.__activePipelineRunId
        ? and(
            eq(pipelineRuns.status, "RUNNING"),
            or(
              ne(pipelineRuns.id, global.__activePipelineRunId),
              lt(pipelineRuns.startedAt, staleCutoff)
            )
          )
        : eq(pipelineRuns.status, "RUNNING");

    const cleaned = await db
      .update(pipelineRuns)
      .set({
        status: "FAILED",
        finishedAt: now,
        stage: "Přerušeno",
        progressText: msg,
        errorMessage: msg,
      })
      .where(condition)
      .returning({ id: pipelineRuns.id });

    if (cleaned.length > 0) {
      if (
        global.__activePipelineRunId &&
        cleaned.some((r) => r.id === global.__activePipelineRunId)
      ) {
        global.__pipelineRunning = false;
        global.__activePipelineRunId = undefined;
      }
      console.warn(
        `[pipeline] Cleaned up ${cleaned.length} stale RUNNING pipeline_runs row(s).`
      );
    }

    return cleaned.length;
  } catch (err) {
    console.warn("[pipeline] cleanupStaleRunningRuns failed:", err);
    return 0;
  }
}

/**
 * Create a RUNNING pipeline_runs record immediately and trigger pipeline asynchronously.
 */
export async function startNewsPipelineAsync(
  trigger: "cron" | "manual" = "manual"
): Promise<{ runId: string; status: "RUNNING" | "ALREADY_RUNNING" }> {
  await cleanupStaleRunningRuns();

  if (global.__pipelineRunning && global.__activePipelineRunId) {
    return {
      runId: global.__activePipelineRunId,
      status: "ALREADY_RUNNING",
    };
  }

  global.__pipelineRunning = true;

  const [runRow] = await db
    .insert(pipelineRuns)
    .values({
      status: "RUNNING",
      trigger,
      stage: "Stahuji zdroje",
      progressText: "Spouštím kontrolu zdrojů…",
    })
    .returning({ id: pipelineRuns.id });

  const runId = runRow.id;
  global.__activePipelineRunId = runId;

  void executePipelineBody(runId, trigger).catch((err) => {
    console.error(`[pipeline] Unhandled async error in run ${runId}:`, err);
  });

  return { runId, status: "RUNNING" };
}

/**
 * Synchronous pipeline entry point (used by /api/cron/fetch-news without ?async=1).
 */
export async function runNewsPipeline(
  trigger: "cron" | "manual" = "cron"
): Promise<PipelineRunSummary> {
  const tracker = new TokenUsageTracker();
  await cleanupStaleRunningRuns();

  if (global.__pipelineRunning) {
    return {
      runId: global.__activePipelineRunId ?? "locked",
      status: "SKIPPED_LOCKED",
      durationMs: 0,
      sourcesChecked: 0,
      sourceErrors: [],
      fetchedCount: 0,
      newArticlesCount: 0,
      urlFilteredCount: 0,
      b2SkippedCleanCs: 0,
      publishedCount: 0,
      junkCount: 0,
      clustersCreated: 0,
      clustersUpdated: 0,
      clustersSynthesized: 0,
      grayZoneEvaluated: 0,
      grayZoneMerged: 0,
      estimatedCostUsd: 0,
      tokenUsage: tracker.getTotals(),
    };
  }

  global.__pipelineRunning = true;

  const [runRow] = await db
    .insert(pipelineRuns)
    .values({
      status: "RUNNING",
      trigger,
      stage: "Stahuji zdroje",
      progressText: "Spouštím kontrolu zdrojů…",
    })
    .returning({ id: pipelineRuns.id });

  global.__activePipelineRunId = runRow.id;
  return executePipelineBody(runRow.id, trigger);
}

async function executePipelineBody(
  runId: string,
  trigger: "cron" | "manual"
): Promise<PipelineRunSummary> {
  const startedAt = Date.now();
  const tracker = new TokenUsageTracker();
  const sourceErrors: Array<{ sourceId: string; error: string }> = [];
  const sourceDeltas = new Map<string, SourceRunDelta>();

  let sourcesTotal = 0;
  let fetchedCount = 0;
  let newArticlesCount = 0;
  let urlFilteredCount = 0;
  let b2SkippedCleanCs = 0;
  let publishedCount = 0;
  let junkCount = 0;
  let clustersCreated = 0;
  let clustersUpdated = 0;
  let clustersSynthesized = 0;
  let grayZoneEvaluated = 0;
  let grayZoneMerged = 0;

  const incSource = (
    sourceId: string,
    field: "published" | "junk",
    amount = 1
  ) => {
    const entry = sourceDeltas.get(sourceId);
    if (entry) entry[field] += amount;
  };

  try {
    const { triageModel, embeddingModel } = getModelConfig();
    const autoMergeThreshold = getAutoMergeThreshold();
    const grayZoneThreshold = getGrayZoneThreshold();
    const maxPerRun = getMaxArticlesPerRun();
    const primaryIsGemini = getProviderKind(triageModel) === "gemini";

    // =========================================================================
    // KROK A: Stažení seznamu článků a deduplikace URL proti DB
    // =========================================================================
    const sources = await loadSourcesConfig();
    sourcesTotal = sources.length;
    await updateRunProgress(
      runId,
      "Stahuji zdroje",
      `Kontroluji ${sources.length} zdrojů…`
    );

    const allRawItems: RawFeedItem[] = [];
    const seenUrlsInRun = new Set<string>();

    await runWithConcurrency(sources, 5, async (source) => {
      try {
        const items = await fetchSourceItems(source);
        sourceDeltas.set(source.id, {
          success: true,
          error: null,
          fetched: items.length,
          published: 0,
          junk: 0,
        });
        for (const item of items) {
          if (!seenUrlsInRun.has(item.url)) {
            seenUrlsInRun.add(item.url);
            allRawItems.push(item);
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[pipeline] Source "${source.id}" failed:`, message);
        sourceErrors.push({ sourceId: source.id, error: message });
        sourceDeltas.set(source.id, {
          success: false,
          error: message.slice(0, 400),
          fetched: 0,
          published: 0,
          junk: 0,
        });
      }
    });

    fetchedCount = allRawItems.length;

    const existingUrls = new Set<string>();
    const urlList = allRawItems.map((i) => i.url);
    for (const slice of chunkArray(urlList, 200)) {
      const rows = await db
        .select({ url: articles.url })
        .from(articles)
        .where(inArray(articles.url, slice));
      for (const r of rows) {
        existingUrls.add(r.url);
      }
    }

    const unseenItems = allRawItems
      .filter((item) => !existingUrls.has(item.url))
      .sort((a, b) => {
        const timeDiff = b.publishedAt.getTime() - a.publishedAt.getTime();
        if (Math.abs(timeDiff) > 3600_000) return timeDiff;
        return b.sourcePriority - a.sourcePriority;
      })
      .slice(0, maxPerRun);

    newArticlesCount = unseenItems.length;

    // =========================================================================
    // KROK 0: Deterministický URL pre-filtr (0 tokenů, ještě před LLM)
    // =========================================================================
    const urlJunkItems: RawFeedItem[] = [];
    const itemsForTriage: RawFeedItem[] = [];

    for (const item of unseenItems) {
      if (matchesJunkUrlFilter(item.url)) {
        urlJunkItems.push(item);
      } else {
        itemsForTriage.push(item);
      }
    }

    if (urlJunkItems.length > 0) {
      await db
        .insert(articles)
        .values(
          urlJunkItems.map((item) => ({
            sourceId: item.sourceId,
            sourceName: item.sourceName,
            sourcePriority: item.sourcePriority,
            originalTitle: item.originalTitle,
            url: item.url,
            language: item.language,
            status: "HIDDEN_JUNK" as const,
            rejectionReason: "url_filter",
            rssSnippet: item.rssSnippet || null,
            imageUrl: item.imageUrl,
            publishedAt: item.publishedAt,
          }))
        )
        .onConflictDoNothing({ target: articles.url });
      urlFilteredCount = urlJunkItems.length;
      junkCount += urlJunkItems.length;
      for (const item of urlJunkItems) incSource(item.sourceId, "junk");
    }

    console.log(
      `[pipeline] (${trigger}) Step A+0 done: ${fetchedCount} fetched from ${sources.length} sources, ${newArticlesCount} unseen, ${urlFilteredCount} filtered by URL regex, ${itemsForTriage.length} to triage.`
    );

    // =========================================================================
    // KROK B1: Přísná dávková triage (25 článků / 1 API volání)
    // =========================================================================
    interface TriagedRelevant {
      item: RawFeedItem;
      category: StoryCategory;
      clickbaitScore: number;
      needsFetch: boolean;
    }

    const relevantAfterB1: TriagedRelevant[] = [];
    const b1JunkRows: Array<{ item: RawFeedItem; reason: string }> = [];

    const triageChunks = chunkArray(
      itemsForTriage,
      PIPELINE_CONSTANTS.TRIAGE_CHUNK_SIZE
    );
    if (triageChunks.length > 0) {
      await updateRunProgress(
        runId,
        "Triage B1",
        `Třídím ${itemsForTriage.length} nových článků (${triageChunks.length} dávek)…`
      );
    }

    for (let cIdx = 0; cIdx < triageChunks.length; cIdx++) {
      const chunk = triageChunks[cIdx];
      const promptInput = chunk.map((item, idx) => ({
        idx,
        sourceName: item.sourceName,
        title: item.originalTitle,
        snippet: item.rssSnippet.slice(0, 300),
      }));

      try {
        const result = await generateStructuredJson({
          stage: "triageB1",
          model: triageModel,
          systemPrompt: TRIAGE_B1_SYSTEM_PROMPT,
          userPrompt: JSON.stringify(promptInput),
          schema: triageB1BatchSchema,
          jsonSchema: TRIAGE_B1_JSON_SCHEMA,
          tracker,
        });

        const byIdx = new Map<number, TriageB1Item>();
        for (const entry of result.items) {
          byIdx.set(entry.idx, entry);
        }

        for (let idx = 0; idx < chunk.length; idx++) {
          const item = chunk[idx];
          const decision = byIdx.get(idx);
          if (!decision) {
            console.warn(
              `[pipeline] Step B1 missing idx=${idx} for URL ${item.url}; skipping.`
            );
            continue;
          }

          if (!decision.rel) {
            b1JunkRows.push({
              item,
              reason: decision.rej ?? "ostatni",
            });
            continue;
          }

          relevantAfterB1.push({
            item,
            category: decision.cat ?? "Ostatní",
            clickbaitScore: decision.cb ?? 3,
            needsFetch: decision.fetch && !item.rssOnly,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[pipeline] Step B1 batch ${cIdx + 1} failed:`, message);
      }
    }

    if (b1JunkRows.length > 0) {
      await db
        .insert(articles)
        .values(
          b1JunkRows.map(({ item, reason }) => ({
            sourceId: item.sourceId,
            sourceName: item.sourceName,
            sourcePriority: item.sourcePriority,
            originalTitle: item.originalTitle,
            url: item.url,
            language: item.language,
            status: "HIDDEN_JUNK" as const,
            rejectionReason: reason,
            rssSnippet: item.rssSnippet || null,
            imageUrl: item.imageUrl,
            publishedAt: item.publishedAt,
          }))
        )
        .onConflictDoNothing({ target: articles.url });
      junkCount += b1JunkRows.length;
      for (const { item } of b1JunkRows) incSource(item.sourceId, "junk");
    }

    // =========================================================================
    // KROK B2: Přeskočení B2 pro čisté CZ ne-clickbait zdroje + Scraping + Dávkový CZ přepis (BEZ facts_cs)
    // =========================================================================
    interface ReadyArticle {
      item: RawFeedItem;
      category: StoryCategory;
      headlineCs: string;
      perexCs: string;
      density: number;
      imageUrl: string | null;
    }

    const readyForEmbedding: ReadyArticle[] = [];
    const needsB2List: TriagedRelevant[] = [];

    for (const rel of relevantAfterB1) {
      if (
        canSkipB2ForCleanCzech({
          language: rel.item.language,
          clickbaitScore: rel.clickbaitScore,
          needsFetch: rel.needsFetch,
          rssSnippet: rel.item.rssSnippet,
        })
      ) {
        b2SkippedCleanCs += 1;
        readyForEmbedding.push({
          item: rel.item,
          category: rel.category,
          headlineCs: rel.item.originalTitle.trim(),
          perexCs: rel.item.rssSnippet.trim(),
          density: 7,
          imageUrl: rel.item.imageUrl,
        });
      } else {
        needsB2List.push(rel);
      }
    }

    interface ScrapedCandidate extends TriagedRelevant {
      excerpt: string;
      imageUrl: string | null;
    }

    const scrapedCandidates: ScrapedCandidate[] = needsB2List.map((r) => ({
      ...r,
      excerpt: r.item.rssSnippet,
      imageUrl: r.item.imageUrl,
    }));

    const toScrape = scrapedCandidates.filter((c) => c.needsFetch);
    if (toScrape.length > 0) {
      await updateRunProgress(
        runId,
        "Zpracování B2",
        `Stahuji úvody ${toScrape.length} článků…`
      );
      await runWithConcurrency(
        toScrape,
        PIPELINE_CONSTANTS.SCRAPE_CONCURRENCY,
        async (candidate) => {
          const scraped = await fetchArticleInvertedPyramidExcerpt(
            candidate.item.url,
            candidate.clickbaitScore,
            candidate.item.contentSelector
          );
          if (scraped.excerpt && scraped.excerpt.length >= 60) {
            candidate.excerpt = scraped.excerpt;
          }
          if (!candidate.imageUrl && scraped.imageUrl) {
            candidate.imageUrl = scraped.imageUrl;
          }
        }
      );
    }

    const b2JunkRows: ScrapedCandidate[] = [];
    const rewriteChunks = chunkArray(
      scrapedCandidates,
      PIPELINE_CONSTANTS.REWRITE_CHUNK_SIZE
    );
    if (rewriteChunks.length > 0) {
      await updateRunProgress(
        runId,
        "Zpracování B2",
        `Přepisuji ${scrapedCandidates.length} článků (${rewriteChunks.length} dávek, ${b2SkippedCleanCs} čistých CZ přeskočeno)…`
      );
    }

    let completedRewriteBatches = 0;
    const rewriteConcurrency = primaryIsGemini
      ? PIPELINE_CONSTANTS.REWRITE_CONCURRENCY_GEMINI
      : PIPELINE_CONSTANTS.REWRITE_CONCURRENCY_OPENAI;

    await runWithConcurrency(
      rewriteChunks,
      rewriteConcurrency,
      async (chunk) => {
        const promptInput = chunk.map((c, idx) => ({
          idx,
          sourceName: c.item.sourceName,
          language: c.item.language,
          category: c.category,
          title: c.item.originalTitle,
          text: c.excerpt || c.item.originalTitle,
        }));

        try {
          const result = await generateStructuredJson({
            stage: "rewriteB2",
            model: triageModel,
            systemPrompt: REWRITE_B2_SYSTEM_PROMPT,
            userPrompt: JSON.stringify(promptInput),
            schema: rewriteB2BatchSchema,
            jsonSchema: REWRITE_B2_JSON_SCHEMA,
            tracker,
          });

          const byIdx = new Map<number, RewriteB2Item>();
          for (const entry of result.items) {
            byIdx.set(entry.idx, entry);
          }

          for (let idx = 0; idx < chunk.length; idx++) {
            const candidate = chunk[idx];
            const rewritten = byIdx.get(idx);
            if (!rewritten) {
              console.warn(
                `[pipeline] Step B2 missing idx=${idx} for URL ${candidate.item.url}; skipping.`
              );
              continue;
            }

            if (!rewritten.still_relevant) {
              b2JunkRows.push(candidate);
              continue;
            }

            const rawHeadline = rewritten.headline_cs.trim();
            const rawPerex = rewritten.perex_cs.trim();
            if (!rawHeadline || !rawPerex) {
              console.warn(
                `[pipeline] Step B2 returned empty ${!rawHeadline ? "headline_cs" : "perex_cs"} with still_relevant=true for ${candidate.item.url}; using safe fallback.`
              );
            }

            const headlineCs = rawHeadline || candidate.item.originalTitle;
            const perexCs =
              rawPerex ||
              candidate.excerpt.slice(0, 400) ||
              candidate.item.originalTitle;
            const finalCategory = rewritten.cat ?? candidate.category;

            readyForEmbedding.push({
              item: candidate.item,
              category: finalCategory,
              headlineCs,
              perexCs,
              density: rewritten.density,
              imageUrl: candidate.imageUrl,
            });
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error(`[pipeline] Step B2 batch failed:`, message);
        } finally {
          completedRewriteBatches += 1;
          await updateRunProgress(
            runId,
            "Zpracování B2",
            `Přepsáno ${completedRewriteBatches}/${rewriteChunks.length} dávek…`
          );
        }
      }
    );

    if (b2JunkRows.length > 0) {
      await db
        .insert(articles)
        .values(
          b2JunkRows.map((c) => ({
            sourceId: c.item.sourceId,
            sourceName: c.item.sourceName,
            sourcePriority: c.item.sourcePriority,
            originalTitle: c.item.originalTitle,
            url: c.item.url,
            language: c.item.language,
            status: "HIDDEN_JUNK" as const,
            rejectionReason: "b2_clickbait",
            rssSnippet: c.item.rssSnippet || null,
            imageUrl: c.imageUrl,
            publishedAt: c.item.publishedAt,
          }))
        )
        .onConflictDoNothing({ target: articles.url });
      junkCount += b2JunkRows.length;
      for (const c of b2JunkRows) incSource(c.item.sourceId, "junk");
    }

    // =========================================================================
    // KROK C: Dvoustupňové hybridní slučování (1 batch Embeddings + Auto >=0.80 + Šedá zóna 0.64-0.80 LLM)
    // =========================================================================
    const clustersToSynthesize = new Set<string>();
    const touchedClusterIds = new Set<string>();

    if (readyForEmbedding.length > 0) {
      await updateRunProgress(
        runId,
        "Slučování",
        `Generuji embeddingy pro ${readyForEmbedding.length} článků…`
      );

      // Čistý český kompaktní vstup: headline_cs + 1. věta perex_cs
      const embedInputs = readyForEmbedding.map((r) =>
        buildEmbeddingText(r.headlineCs, r.perexCs)
      );
      const embeddings = await generateEmbeddingsBatch({
        texts: embedInputs,
        model: embeddingModel,
        tracker,
      });

      // Phase C1: Find up to 3 candidates (>= 0.64) across DB (14d) AND earlier articles in this run
      interface MergePlan {
        autoMatch: CandidateClusterMatch | null;
        grayZoneCandidates: CandidateClusterMatch[];
      }

      const mergePlans: MergePlan[] = [];

      for (let i = 0; i < readyForEmbedding.length; i++) {
        const emb = embeddings[i];
        const dbCandidates = await findCandidateClustersInWindow(
          emb,
          grayZoneThreshold,
          3
        );

        // Also compare against earlier articles in this same run to merge intra-run duplicates
        const inRunCandidates: CandidateClusterMatch[] = [];
        for (let j = 0; j < i; j++) {
          const sim = cosineSimilarity(emb, embeddings[j]);
          if (sim >= grayZoneThreshold) {
            const earlier = readyForEmbedding[j];
            inRunCandidates.push({
              id: `new:${j}`,
              headlineCs: earlier.headlineCs,
              category: earlier.category,
              latestPublishedAt: earlier.item.publishedAt.toISOString(),
              embedding: embeddings[j],
              similarity: sim,
              isVirtual: true,
            });
          }
        }

        const combined = [...dbCandidates, ...inRunCandidates]
          .sort((a, b) => b.similarity - a.similarity)
          .slice(0, 3);

        if (combined.length > 0 && combined[0].similarity >= autoMergeThreshold) {
          mergePlans.push({
            autoMatch: combined[0],
            grayZoneCandidates: [],
          });
        } else if (combined.length > 0) {
          mergePlans.push({
            autoMatch: null,
            grayZoneCandidates: combined,
          });
        } else {
          mergePlans.push({
            autoMatch: null,
            grayZoneCandidates: [],
          });
        }
      }

      // Phase C2: Batch LLM Judge for ALL gray-zone items (0.64 <= similarity < 0.80)
      const grayZoneIndices = mergePlans
        .map((plan, idx) => (plan.grayZoneCandidates.length > 0 ? idx : -1))
        .filter((idx) => idx >= 0);

      grayZoneEvaluated = grayZoneIndices.length;
      const judgeDecisions = new Map<number, CandidateClusterMatch>();

      if (grayZoneIndices.length > 0) {
        await updateRunProgress(
          runId,
          "Slučování",
          `Ověřuji ${grayZoneIndices.length} témat v šedé zóně (0.64–0.80)…`
        );

        const judgeChunks = chunkArray(
          grayZoneIndices,
          PIPELINE_CONSTANTS.JUDGE_CHUNK_SIZE
        );

        for (const chunkIndices of judgeChunks) {
          const localCandidateMap = new Map<
            number,
            Map<number, CandidateClusterMatch>
          >();

          const payload = chunkIndices.map((articleIdx) => {
            const art = readyForEmbedding[articleIdx];
            const candidates = mergePlans[articleIdx].grayZoneCandidates;
            const idMap = new Map<number, CandidateClusterMatch>();
            localCandidateMap.set(articleIdx, idMap);

            return {
              idx: articleIdx,
              article: {
                headline_cs: art.headlineCs,
                first_sentence: extractFirstSentence(art.perexCs),
                publishedAt: art.item.publishedAt.toISOString().slice(0, 16),
              },
              candidates: candidates.map((c, candIdx) => {
                const localId = candIdx + 1;
                idMap.set(localId, c);
                return {
                  id: localId,
                  headlineCs: c.headlineCs,
                  latestPublishedAt: c.latestPublishedAt.slice(0, 16),
                };
              }),
            };
          });

          try {
            const judgeResult = await generateStructuredJson({
              stage: "clusterJudgeC",
              model: triageModel,
              systemPrompt: CLUSTER_JUDGE_SYSTEM_PROMPT,
              userPrompt: JSON.stringify(payload),
              schema: clusterJudgeBatchSchema,
              jsonSchema: CLUSTER_JUDGE_JSON_SCHEMA,
              tracker,
            });

            for (const decision of judgeResult.items) {
              if (decision.matchId === null) continue;
              if (judgeDecisions.has(decision.idx)) continue;
              const idMap = localCandidateMap.get(decision.idx);
              const matched = idMap?.get(decision.matchId);
              if (matched) {
                judgeDecisions.set(decision.idx, matched);
                grayZoneMerged += 1;
              }
            }
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            console.error(`[pipeline] Step C gray-zone judge failed:`, message);
          }
        }
      }

      // Phase C3: Sequential insertion resolving both DB and transitive in-run merges
      const resolvedClusterIdByIdx = new Map<number, string>();
      const clusterMetaCache = new Map<
        string,
        { embedding: number[]; category: string }
      >();

      for (let i = 0; i < readyForEmbedding.length; i++) {
        const candidate = readyForEmbedding[i];
        const embedding = embeddings[i];
        const plan = mergePlans[i];
        const chosenMatch = plan.autoMatch ?? judgeDecisions.get(i) ?? null;

        try {
          const storedSummary = formatStoredSummary(
            candidate.headlineCs,
            candidate.perexCs
          );

          // Resolve virtual "new:<j>" IDs transitively to the real DB cluster created for article j
          let targetDbClusterId: string | null = null;
          const matchSimilarity = chosenMatch?.similarity ?? 0;

          if (chosenMatch) {
            if (chosenMatch.isVirtual && chosenMatch.id.startsWith("new:")) {
              const refIdx = Number(chosenMatch.id.slice(4));
              targetDbClusterId = resolvedClusterIdByIdx.get(refIdx) ?? null;
            } else {
              targetDbClusterId = chosenMatch.id;
              if (!clusterMetaCache.has(chosenMatch.id)) {
                clusterMetaCache.set(chosenMatch.id, {
                  embedding: chosenMatch.embedding,
                  category: chosenMatch.category,
                });
              }
            }
          }

          if (!targetDbClusterId) {
            // Create brand-new StoryCluster
            const [createdCluster] = await db
              .insert(storyClusters)
              .values({
                headlineCs: candidate.headlineCs,
                perexCs: candidate.perexCs,
                category: candidate.category,
                embedding,
                imageUrl: candidate.imageUrl,
                firstPublishedAt: candidate.item.publishedAt,
                latestPublishedAt: candidate.item.publishedAt,
              })
              .returning({ id: storyClusters.id });

            const inserted = await db
              .insert(articles)
              .values({
                clusterId: createdCluster.id,
                sourceId: candidate.item.sourceId,
                sourceName: candidate.item.sourceName,
                sourcePriority: candidate.item.sourcePriority,
                originalTitle: candidate.item.originalTitle,
                url: candidate.item.url,
                language: candidate.item.language,
                status: "PUBLISHED",
                rssSnippet: candidate.item.rssSnippet || null,
                extractedFacts: storedSummary,
                informationDensityScore: candidate.density,
                imageUrl: candidate.imageUrl,
                publishedAt: candidate.item.publishedAt,
              })
              .onConflictDoNothing({ target: articles.url })
              .returning({ id: articles.id });

            if (inserted.length > 0) {
              await db
                .update(storyClusters)
                .set({ bestArticleId: inserted[0].id })
                .where(eq(storyClusters.id, createdCluster.id));

              publishedCount += 1;
              clustersCreated += 1;
              touchedClusterIds.add(createdCluster.id);
              resolvedClusterIdByIdx.set(i, createdCluster.id);
              clusterMetaCache.set(createdCluster.id, {
                embedding,
                category: candidate.category,
              });
              incSource(candidate.item.sourceId, "published");
            } else {
              await db
                .delete(storyClusters)
                .where(eq(storyClusters.id, createdCluster.id));
            }
          } else {
            // Attach to existing DB cluster (NEVER alter user_article_states.status)
            const existingArticles = await db
              .select({
                sourcePriority: articles.sourcePriority,
              })
              .from(articles)
              .where(
                and(
                  eq(articles.clusterId, targetDbClusterId),
                  eq(articles.status, "PUBLISHED")
                )
              );

            const maxExistingPriority = existingArticles.reduce(
              (max, a) => Math.max(max, a.sourcePriority),
              0
            );
            const hasTopPrioritySource = maxExistingPriority >= 9;

            const inserted = await db
              .insert(articles)
              .values({
                clusterId: targetDbClusterId,
                sourceId: candidate.item.sourceId,
                sourceName: candidate.item.sourceName,
                sourcePriority: candidate.item.sourcePriority,
                originalTitle: candidate.item.originalTitle,
                url: candidate.item.url,
                language: candidate.item.language,
                status: "PUBLISHED",
                rssSnippet: candidate.item.rssSnippet || null,
                extractedFacts: storedSummary,
                informationDensityScore: candidate.density,
                imageUrl: candidate.imageUrl,
                publishedAt: candidate.item.publishedAt,
              })
              .onConflictDoNothing({ target: articles.url })
              .returning({ id: articles.id });

            if (inserted.length > 0) {
              publishedCount += 1;
              incSource(candidate.item.sourceId, "published");
              resolvedClusterIdByIdx.set(i, targetDbClusterId);

              let cachedMeta = clusterMetaCache.get(targetDbClusterId);
              if (!cachedMeta) {
                const [row] = await db
                  .select({
                    embedding: storyClusters.embedding,
                    category: storyClusters.category,
                  })
                  .from(storyClusters)
                  .where(eq(storyClusters.id, targetDbClusterId))
                  .limit(1);
                if (row) {
                  cachedMeta = {
                    embedding: row.embedding,
                    category: row.category,
                  };
                }
              }

              if (cachedMeta) {
                const updatedEmbedding = blendAndNormalizeEmbeddings(
                  cachedMeta.embedding,
                  embedding,
                  existingArticles.length
                );
                const mergedCategory =
                  cachedMeta.category === "Praha 6 & Praha" ||
                  candidate.category === "Praha 6 & Praha"
                    ? "Praha 6 & Praha"
                    : cachedMeta.category;

                await db
                  .update(storyClusters)
                  .set({
                    embedding: updatedEmbedding,
                    category: mergedCategory,
                    updatedAt: new Date(),
                  })
                  .where(eq(storyClusters.id, targetDbClusterId));

                clusterMetaCache.set(targetDbClusterId, {
                  embedding: updatedEmbedding,
                  category: mergedCategory,
                });
              }

              if (!touchedClusterIds.has(targetDbClusterId)) {
                clustersUpdated += 1;
                touchedClusterIds.add(targetDbClusterId);
              }

              await refreshClusterMetadata(targetDbClusterId);

              const skipSynthesis =
                hasTopPrioritySource &&
                candidate.item.sourcePriority < maxExistingPriority &&
                matchSimilarity >=
                  PIPELINE_CONSTANTS.HIGH_SIMILARITY_SKIP_SYNTHESIS;

              if (!skipSynthesis) {
                clustersToSynthesize.add(targetDbClusterId);
              }
            }
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error(
            `[pipeline] Step C failed for ${candidate.item.url}:`,
            message
          );
        }
      }
    }

    // =========================================================================
    // KROK D: Podmíněná syntéza pouze pro sloučené clustery s >= 2 články
    // =========================================================================
    const synthesizedForReembed: Array<{ clusterId: string; embedText: string }> =
      [];

    if (clustersToSynthesize.size > 0) {
      await updateRunProgress(
        runId,
        "Syntéza D",
        `Sjednocuji ${clustersToSynthesize.size} vícedrojových událostí…`
      );
    }

    const synthConcurrency = primaryIsGemini ? 1 : 3;
    await runWithConcurrency(
      Array.from(clustersToSynthesize),
      synthConcurrency,
      async (clusterId) => {
        try {
          const res = await synthesizeCluster(clusterId, tracker);
          if (res) {
            synthesizedForReembed.push(res);
            clustersSynthesized += 1;
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error(
            `[pipeline] Step D synthesis failed for cluster ${clusterId}:`,
            message
          );
        }
      }
    );

    if (synthesizedForReembed.length > 0) {
      try {
        const refreshedVectors = await generateEmbeddingsBatch({
          texts: synthesizedForReembed.map((s) => s.embedText),
          model: embeddingModel,
          tracker,
        });
        for (let i = 0; i < synthesizedForReembed.length; i++) {
          await db
            .update(storyClusters)
            .set({ embedding: refreshedVectors[i] })
            .where(eq(storyClusters.id, synthesizedForReembed[i].clusterId));
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(
          `[pipeline] Step D cluster re-embedding skipped:`,
          message
        );
      }
    }

    await flushSourceHealthDeltas(sourceDeltas);

    const tokenUsage = tracker.getTotals();
    const estimatedCostUsd = tokenUsage.estimatedCostUsd;
    const durationMs = Date.now() - startedAt;
    const detailsJson: PipelineRunDetails = {
      sourceErrors,
      apiCalls: tokenUsage.apiCalls,
      clustersSynthesized,
      b2SkippedCleanCs,
      grayZoneEvaluated,
      grayZoneMerged,
    };

    await db
      .update(pipelineRuns)
      .set({
        status: "COMPLETED",
        stage: "Hotovo",
        progressText: `+${publishedCount} článků (${clustersCreated} nových událostí, ${junkCount} vyřazeno)`,
        finishedAt: new Date(),
        durationMs,
        sourcesTotal,
        sourcesFailed: sourceErrors.length,
        fetchedCount,
        newArticlesCount,
        urlFilteredCount,
        publishedCount,
        junkCount,
        clustersCreated,
        clustersUpdated,
        promptTokens: tokenUsage.promptTokens,
        cachedTokens: tokenUsage.cachedTokens,
        completionTokens: tokenUsage.completionTokens,
        embeddingTokens: tokenUsage.embeddingTokens,
        estimatedCostUsd,
        primaryRequests: tokenUsage.primaryRequests,
        fallbackRequests: tokenUsage.fallbackRequests,
        rateLimitWaits: tokenUsage.rateLimitWaits,
        providerBreakdownJson: tokenUsage.providerBreakdown,
        errorMessage: null,
        errorSummary:
          sourceErrors.length > 0 ? JSON.stringify(sourceErrors) : null,
        detailsJson,
      })
      .where(eq(pipelineRuns.id, runId));

    console.log(
      `[pipeline] Run ${runId} COMPLETED in ${durationMs}ms | url_filtered=${urlFilteredCount} b2_skipped_cs=${b2SkippedCleanCs} published=${publishedCount} junk=${junkCount} clusters(+${clustersCreated}/~${clustersUpdated}) gray_zone=${grayZoneMerged}/${grayZoneEvaluated} step_d=${clustersSynthesized} | primary=${tokenUsage.primaryRequests} fallback=${tokenUsage.fallbackRequests} waits_429=${tokenUsage.rateLimitWaits} | tokens(prompt=${tokenUsage.promptTokens}, cached=${tokenUsage.cachedTokens}, out=${tokenUsage.completionTokens}, reasoning=${tokenUsage.reasoningTokens}, embed=${tokenUsage.embeddingTokens}) est_usd=$${estimatedCostUsd.toFixed(4)}`
    );

    return {
      runId,
      status: "COMPLETED",
      durationMs,
      sourcesChecked: sourcesTotal,
      sourceErrors,
      fetchedCount,
      newArticlesCount,
      urlFilteredCount,
      b2SkippedCleanCs,
      publishedCount,
      junkCount,
      clustersCreated,
      clustersUpdated,
      clustersSynthesized,
      grayZoneEvaluated,
      grayZoneMerged,
      estimatedCostUsd,
      tokenUsage,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const tokenUsage = tracker.getTotals();
    const estimatedCostUsd = tokenUsage.estimatedCostUsd;
    const durationMs = Date.now() - startedAt;
    console.error(`[pipeline] Run ${runId} FAILED:`, message);

    await flushSourceHealthDeltas(sourceDeltas);

    await db
      .update(pipelineRuns)
      .set({
        status: "FAILED",
        stage: "Chyba",
        progressText: message.slice(0, 200),
        finishedAt: new Date(),
        durationMs,
        sourcesTotal,
        sourcesFailed: sourceErrors.length,
        fetchedCount,
        newArticlesCount,
        urlFilteredCount,
        publishedCount,
        junkCount,
        clustersCreated,
        clustersUpdated,
        promptTokens: tokenUsage.promptTokens,
        cachedTokens: tokenUsage.cachedTokens,
        completionTokens: tokenUsage.completionTokens,
        embeddingTokens: tokenUsage.embeddingTokens,
        estimatedCostUsd,
        primaryRequests: tokenUsage.primaryRequests,
        fallbackRequests: tokenUsage.fallbackRequests,
        rateLimitWaits: tokenUsage.rateLimitWaits,
        providerBreakdownJson: tokenUsage.providerBreakdown,
        errorMessage: message,
        errorSummary: message,
        detailsJson: {
          sourceErrors,
          apiCalls: tokenUsage.apiCalls,
          clustersSynthesized,
          b2SkippedCleanCs,
          grayZoneEvaluated,
          grayZoneMerged,
        },
      })
      .where(eq(pipelineRuns.id, runId));

    throw err;
  } finally {
    global.__pipelineRunning = false;
    global.__activePipelineRunId = undefined;
  }
}

/**
 * Restore a HIDDEN_JUNK article back into the main feed.
 */
export async function restoreJunkArticle(articleId: string): Promise<{
  articleId: string;
  clusterId: string;
}> {
  const [article] = await db
    .select()
    .from(articles)
    .where(eq(articles.id, articleId))
    .limit(1);

  if (!article) {
    throw new Error("Článek nebyl nalezen.");
  }

  const tracker = new TokenUsageTracker();
  const { triageModel, embeddingModel } = getModelConfig();
  const autoMergeThreshold = getAutoMergeThreshold();

  const scraped = await fetchArticleInvertedPyramidExcerpt(article.url, 7);
  const finalImageUrl = article.imageUrl ?? scraped.imageUrl;

  const rewriteBatch = await generateStructuredJson({
    stage: "rewriteB2",
    model: triageModel,
    systemPrompt: REWRITE_B2_SYSTEM_PROMPT,
    userPrompt: JSON.stringify([
      {
        idx: 0,
        sourceName: article.sourceName,
        language: article.language,
        category: "Ostatní",
        title: article.originalTitle,
        text: `Uživatel ručně obnovil tento článek (vždy nastav still_relevant=true).\n${scraped.excerpt ?? article.rssSnippet ?? article.originalTitle}`,
      },
    ]),
    schema: rewriteB2BatchSchema,
    jsonSchema: REWRITE_B2_JSON_SCHEMA,
    tracker,
  });

  const rewritten = rewriteBatch.items[0];
  const headlineCs = rewritten?.headline_cs.trim() || article.originalTitle;
  const perexCs =
    rewritten?.perex_cs.trim() ||
    scraped.excerpt?.slice(0, 400) ||
    article.rssSnippet ||
    article.originalTitle;
  const restoredCategory = rewritten?.cat ?? "Ostatní";
  const densityScore = rewritten?.density ?? 6;
  const storedSummary = formatStoredSummary(headlineCs, perexCs);

  const embedding = await generateEmbedding({
    text: buildEmbeddingText(headlineCs, perexCs),
    model: embeddingModel,
    tracker,
  });

  const candidates = await findCandidateClustersInWindow(
    embedding,
    autoMergeThreshold,
    1
  );
  const nearest = candidates[0] ?? null;
  let clusterId: string;
  let merged = false;

  if (nearest) {
    clusterId = nearest.id;
    merged = true;
    await db
      .update(storyClusters)
      .set({ updatedAt: new Date() })
      .where(eq(storyClusters.id, clusterId));
  } else {
    const [created] = await db
      .insert(storyClusters)
      .values({
        headlineCs,
        perexCs,
        category: restoredCategory,
        embedding,
        bestArticleId: articleId,
        imageUrl: finalImageUrl,
        firstPublishedAt: article.publishedAt,
        latestPublishedAt: article.publishedAt,
      })
      .returning({ id: storyClusters.id });
    clusterId = created.id;
  }

  await db
    .update(articles)
    .set({
      clusterId,
      status: "PUBLISHED",
      rejectionReason: null,
      extractedFacts: storedSummary,
      informationDensityScore: densityScore,
      imageUrl: finalImageUrl,
    })
    .where(eq(articles.id, articleId));

  await refreshClusterMetadata(clusterId);

  if (merged) {
    const synth = await synthesizeCluster(clusterId, tracker);
    if (synth) {
      const updatedEmbedding = await generateEmbedding({
        text: synth.embedText,
        model: embeddingModel,
        tracker,
      });
      await db
        .update(storyClusters)
        .set({ embedding: updatedEmbedding })
        .where(eq(storyClusters.id, clusterId));
    }
  }

  const tokens = tracker.getTotals();
  console.log(
    `[pipeline] Restored junk article ${articleId} -> cluster ${clusterId} | primary=${tokens.primaryRequests} fallback=${tokens.fallbackRequests} tokens=${tokens.grandTotalTokens}`
  );

  return { articleId, clusterId };
}
