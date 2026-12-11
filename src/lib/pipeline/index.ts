import { and, cosineDistance, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { articles, pipelineRuns, storyClusters } from "@/db/schema";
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
} from "@/lib/ai/client";
import {
  REWRITE_B2_JSON_SCHEMA,
  REWRITE_B2_SYSTEM_PROMPT,
  SYNTHESIZE_D_JSON_SCHEMA,
  SYNTHESIZE_D_SYSTEM_PROMPT,
  TRIAGE_B1_JSON_SCHEMA,
  TRIAGE_B1_SYSTEM_PROMPT,
  rewriteB2BatchSchema,
  synthesizeDSchema,
  triageB1BatchSchema,
  type RewriteB2Item,
  type TriageB1Item,
} from "@/lib/ai/prompts";
import {
  blendAndNormalizeEmbeddings,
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
  publishedCount: number;
  junkCount: number;
  clustersCreated: number;
  clustersUpdated: number;
  clustersSynthesized: number;
  tokenUsage: ReturnType<TokenUsageTracker["getTotals"]>;
}

declare global {
  // eslint-disable-next-line no-var
  var __pipelineRunning: boolean | undefined;
}

const DEFAULT_CLUSTER_THRESHOLD = 0.84;
const HIGH_SIMILARITY_SKIP_SYNTHESIS = 0.92;
const CLUSTER_WINDOW_DAYS = 14;
const TRIAGE_CHUNK_SIZE = 25;
const REWRITE_CHUNK_SIZE = 9;
const SCRAPE_CONCURRENCY = 5;

function getClusterThreshold(): number {
  const parsed = Number(process.env.PIPELINE_CLUSTER_THRESHOLD);
  if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 0.99) {
    return parsed;
  }
  return DEFAULT_CLUSTER_THRESHOLD;
}

function getMaxArticlesPerRun(): number {
  const parsed = Number(process.env.PIPELINE_MAX_ARTICLES_PER_RUN);
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.floor(parsed);
  }
  return 80;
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

function formatStoredFacts(
  headlineCs: string,
  perexCs: string,
  factsCs: string
): string {
  return `Nadpis: ${headlineCs.trim()}\nPerex: ${perexCs.trim()}\nFakta: ${factsCs.trim()}`;
}

/**
 * Find the closest existing StoryCluster updated within the last 14 days
 * with cosine similarity >= threshold.
 */
async function findNearestClusterInWindow(
  embedding: number[],
  threshold: number
): Promise<{
  id: string;
  embedding: number[];
  category: string;
  similarity: number;
} | null> {
  const windowStart = new Date(
    Date.now() - CLUSTER_WINDOW_DAYS * 24 * 60 * 60 * 1000
  );
  const similarityExpr = sql<number>`1 - (${cosineDistance(
    storyClusters.embedding,
    embedding
  )})`;

  const matches = await db
    .select({
      id: storyClusters.id,
      embedding: storyClusters.embedding,
      category: storyClusters.category,
      similarity: similarityExpr,
    })
    .from(storyClusters)
    .where(
      and(
        gte(storyClusters.updatedAt, windowStart),
        sql`1 - (${cosineDistance(storyClusters.embedding, embedding)}) >= ${threshold}`
      )
    )
    .orderBy(desc(similarityExpr))
    .limit(1);

  if (matches.length === 0) return null;
  const top = matches[0];
  return {
    id: top.id,
    embedding: top.embedding,
    category: top.category,
    similarity: Number(top.similarity),
  };
}

/**
 * Deterministically recompute and persist StoryCluster.bestArticleId without LLM.
 */
async function recomputeClusterBestArticle(clusterId: string): Promise<void> {
  const clusterArticles = await db
    .select({
      id: articles.id,
      sourcePriority: articles.sourcePriority,
      informationDensityScore: articles.informationDensityScore,
      language: articles.language,
      publishedAt: articles.publishedAt,
    })
    .from(articles)
    .where(
      and(eq(articles.clusterId, clusterId), eq(articles.status, "PUBLISHED"))
    );

  const bestArticleId = selectBestArticleId(clusterArticles);
  if (bestArticleId) {
    await db
      .update(storyClusters)
      .set({ bestArticleId })
      .where(eq(storyClusters.id, clusterId));
  }
}

/**
 * Krok D: Conditional synthesis for merged clusters with >= 2 published articles.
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
      headlineCs: storyClusters.headlineCs,
      perexCs: storyClusters.perexCs,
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
    embedText: `${headlineCs}\n${perexCs}`,
  };
}

/**
 * Refactored 5-step token-efficient AI news pipeline:
 * Step A: Fetch RSS/scrape & DB URL deduplication
 * Step 0: Deterministic regex URL pre-filter (0 tokens)
 * Step B1: Batched triage (25 articles / 1 API call, strict compact json_schema)
 * Step B2: Selective parallel scraping (concurrency 5, 8s timeout) + Batched CZ rewrite (9 articles / call)
 * Step C: Single batched embeddings call + sequential 14-day pgvector clustering + deterministic bestArticleId
 * Step D: Conditional synthesis only for merged clusters (>= 2 articles) that need merging
 */
export async function runNewsPipeline(
  trigger: "cron" | "manual" = "cron"
): Promise<PipelineRunSummary> {
  const startedAt = Date.now();
  const tracker = new TokenUsageTracker();

  if (global.__pipelineRunning) {
    return {
      runId: "locked",
      status: "SKIPPED_LOCKED",
      durationMs: 0,
      sourcesChecked: 0,
      sourceErrors: [],
      fetchedCount: 0,
      newArticlesCount: 0,
      urlFilteredCount: 0,
      publishedCount: 0,
      junkCount: 0,
      clustersCreated: 0,
      clustersUpdated: 0,
      clustersSynthesized: 0,
      tokenUsage: tracker.getTotals(),
    };
  }

  global.__pipelineRunning = true;

  const [runRow] = await db
    .insert(pipelineRuns)
    .values({
      status: "RUNNING",
      trigger,
    })
    .returning({ id: pipelineRuns.id });

  const runId = runRow.id;
  const sourceErrors: Array<{ sourceId: string; error: string }> = [];
  let fetchedCount = 0;
  let newArticlesCount = 0;
  let urlFilteredCount = 0;
  let publishedCount = 0;
  let junkCount = 0;
  let clustersCreated = 0;
  let clustersUpdated = 0;
  let clustersSynthesized = 0;

  try {
    const { triageModel, embeddingModel } = getModelConfig();
    const threshold = getClusterThreshold();
    const maxPerRun = getMaxArticlesPerRun();

    // =========================================================================
    // KROK A: Stažení seznamu článků a deduplikace URL proti DB
    // =========================================================================
    const sources = await loadSourcesConfig();
    const allRawItems: RawFeedItem[] = [];
    const seenUrlsInRun = new Set<string>();

    await runWithConcurrency(sources, 5, async (source) => {
      try {
        const items = await fetchSourceItems(source);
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
        const timeA = a.publishedAt ? a.publishedAt.getTime() : 0;
        const timeB = b.publishedAt ? b.publishedAt.getTime() : 0;
        if (Math.abs(timeB - timeA) > 3600_000) return timeB - timeA;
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
            publishedAt: item.publishedAt,
          }))
        )
        .onConflictDoNothing({ target: articles.url });
      urlFilteredCount = urlJunkItems.length;
      junkCount += urlJunkItems.length;
    }

    console.log(
      `[pipeline] Step A+0 done: ${fetchedCount} fetched from ${sources.length} sources, ${newArticlesCount} unseen, ${urlFilteredCount} filtered by URL regex, ${itemsForTriage.length} to triage.`
    );

    // =========================================================================
    // KROK B1: Dávková triage (25 článků / 1 API volání, kompaktní JSON)
    // =========================================================================
    interface TriagedRelevant {
      item: RawFeedItem;
      category: StoryCategory;
      clickbaitScore: number;
      needsFetch: boolean;
    }

    const relevantAfterB1: TriagedRelevant[] = [];
    const b1JunkRows: Array<{ item: RawFeedItem; reason: string }> = [];

    const triageChunks = chunkArray(itemsForTriage, TRIAGE_CHUNK_SIZE);
    for (const chunk of triageChunks) {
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
            needsFetch: decision.fetch,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[pipeline] Step B1 batch failed:`, message);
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
            publishedAt: item.publishedAt,
          }))
        )
        .onConflictDoNothing({ target: articles.url });
      junkCount += b1JunkRows.length;
    }

    // =========================================================================
    // KROK B2: Paralelní scraping (jen fetch===true, p-limit 5) + Dávkový CZ přepis (9 / volání)
    // =========================================================================
    interface ScrapedCandidate extends TriagedRelevant {
      excerpt: string;
    }

    const scrapedCandidates: ScrapedCandidate[] = relevantAfterB1.map((r) => ({
      ...r,
      excerpt: r.item.rssSnippet,
    }));

    const toScrape = scrapedCandidates.filter((c) => c.needsFetch);
    await runWithConcurrency(toScrape, SCRAPE_CONCURRENCY, async (candidate) => {
      const downloaded = await fetchArticleInvertedPyramidExcerpt(
        candidate.item.url,
        candidate.clickbaitScore,
        candidate.item.contentSelector
      );
      if (downloaded && downloaded.length >= 60) {
        candidate.excerpt = downloaded;
      }
    });

    interface RewrittenArticle {
      item: RawFeedItem;
      category: StoryCategory;
      headlineCs: string;
      perexCs: string;
      factsCs: string;
      density: number;
    }

    const readyForEmbedding: RewrittenArticle[] = [];
    const b2JunkRows: RawFeedItem[] = [];

    const rewriteChunks = chunkArray(scrapedCandidates, REWRITE_CHUNK_SIZE);
    for (const chunk of rewriteChunks) {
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
            b2JunkRows.push(candidate.item);
            continue;
          }

          const headlineCs =
            rewritten.headline_cs.trim() || candidate.item.originalTitle;
          const perexCs =
            rewritten.perex_cs.trim() ||
            candidate.excerpt.slice(0, 400) ||
            candidate.item.originalTitle;
          const factsCs = rewritten.facts_cs.trim() || perexCs;

          readyForEmbedding.push({
            item: candidate.item,
            category: candidate.category,
            headlineCs,
            perexCs,
            factsCs,
            density: rewritten.density,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[pipeline] Step B2 batch failed:`, message);
      }
    }

    if (b2JunkRows.length > 0) {
      await db
        .insert(articles)
        .values(
          b2JunkRows.map((item) => ({
            sourceId: item.sourceId,
            sourceName: item.sourceName,
            sourcePriority: item.sourcePriority,
            originalTitle: item.originalTitle,
            url: item.url,
            language: item.language,
            status: "HIDDEN_JUNK" as const,
            rejectionReason: "b2_clickbait",
            publishedAt: item.publishedAt,
          }))
        )
        .onConflictDoNothing({ target: articles.url });
      junkCount += b2JunkRows.length;
    }

    // =========================================================================
    // KROK C: Jedno dávkové volání Embeddings + Sekvenční pgvector slučování (okno 14 dní)
    // =========================================================================
    const clustersToSynthesize = new Set<string>();
    const touchedClusterIds = new Set<string>();

    if (readyForEmbedding.length > 0) {
      const embedInputs = readyForEmbedding.map(
        (r) => `${r.headlineCs}\n${r.perexCs}`
      );
      const embeddings = await generateEmbeddingsBatch({
        texts: embedInputs,
        model: embeddingModel,
        tracker,
      });

      // Sekvenční smyčka (duplikáty v rámci jednoho běhu se korektně sloučí)
      for (let i = 0; i < readyForEmbedding.length; i++) {
        const candidate = readyForEmbedding[i];
        const embedding = embeddings[i];

        try {
          const nearest = await findNearestClusterInWindow(embedding, threshold);
          const storedFacts = formatStoredFacts(
            candidate.headlineCs,
            candidate.perexCs,
            candidate.factsCs
          );

          if (!nearest) {
            // Nový StoryCluster rovnou s českým nadpisem, perexem a embeddingem (bez Kroku D)
            const [createdCluster] = await db
              .insert(storyClusters)
              .values({
                headlineCs: candidate.headlineCs,
                perexCs: candidate.perexCs,
                category: candidate.category,
                embedding,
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
                extractedFacts: storedFacts,
                informationDensityScore: candidate.density,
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
            } else {
              // Clean up orphan cluster if URL raced with another process
              await db
                .delete(storyClusters)
                .where(eq(storyClusters.id, createdCluster.id));
            }
          } else {
            // Připnutí k existujícímu clusteru (NIKDY neměnit user_article_states.isRead)
            const existingArticles = await db
              .select({
                sourcePriority: articles.sourcePriority,
              })
              .from(articles)
              .where(
                and(
                  eq(articles.clusterId, nearest.id),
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
                clusterId: nearest.id,
                sourceId: candidate.item.sourceId,
                sourceName: candidate.item.sourceName,
                sourcePriority: candidate.item.sourcePriority,
                originalTitle: candidate.item.originalTitle,
                url: candidate.item.url,
                language: candidate.item.language,
                status: "PUBLISHED",
                extractedFacts: storedFacts,
                informationDensityScore: candidate.density,
                publishedAt: candidate.item.publishedAt,
              })
              .onConflictDoNothing({ target: articles.url })
              .returning({ id: articles.id });

            if (inserted.length > 0) {
              publishedCount += 1;

              const updatedEmbedding = blendAndNormalizeEmbeddings(
                nearest.embedding,
                embedding,
                existingArticles.length
              );

              await db
                .update(storyClusters)
                .set({
                  embedding: updatedEmbedding,
                  category:
                    nearest.category === "Praha 6 & Praha" ||
                    candidate.category === "Praha 6 & Praha"
                      ? "Praha 6 & Praha"
                      : nearest.category,
                  updatedAt: new Date(),
                })
                .where(eq(storyClusters.id, nearest.id));

              if (!touchedClusterIds.has(nearest.id)) {
                clustersUpdated += 1;
                touchedClusterIds.add(nearest.id);
              }

              // Deterministický přepočet bestArticleId
              await recomputeClusterBestArticle(nearest.id);

              // Podmínka pro Krok D: přeskočit přepis pokud cluster už má silný zdroj (>=9),
              // nový článek má nižší prioritu a je téměř identický (>= 0.92).
              const skipSynthesis =
                hasTopPrioritySource &&
                candidate.item.sourcePriority < maxExistingPriority &&
                nearest.similarity >= HIGH_SIMILARITY_SKIP_SYNTHESIS;

              if (!skipSynthesis) {
                clustersToSynthesize.add(nearest.id);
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

    await runWithConcurrency(
      Array.from(clustersToSynthesize),
      3,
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
          `[pipeline] Step D cluster re-embedding skipped due to error:`,
          message
        );
      }
    }

    const tokenUsage = tracker.getTotals();
    const durationMs = Date.now() - startedAt;

    await db
      .update(pipelineRuns)
      .set({
        status: "COMPLETED",
        finishedAt: new Date(),
        fetchedCount,
        newArticlesCount,
        publishedCount,
        junkCount,
        clustersCreated,
        clustersUpdated,
        promptTokens: tokenUsage.promptTokens,
        completionTokens: tokenUsage.completionTokens,
        embeddingTokens: tokenUsage.embeddingTokens,
        errorSummary:
          sourceErrors.length > 0 ? JSON.stringify(sourceErrors) : null,
      })
      .where(eq(pipelineRuns.id, runId));

    console.log(
      `[pipeline] Run ${runId} COMPLETED in ${durationMs}ms | url_filtered=${urlFilteredCount} published=${publishedCount} junk=${junkCount} clusters(+${clustersCreated}/~${clustersUpdated}) step_d_clusters=${clustersSynthesized} | api_calls=${tokenUsage.apiCalls} prompt_tokens=${tokenUsage.promptTokens} cached_tokens=${tokenUsage.cachedTokens} completion_tokens=${tokenUsage.completionTokens} embed_tokens=${tokenUsage.embeddingTokens}`
    );

    return {
      runId,
      status: "COMPLETED",
      durationMs,
      sourcesChecked: sources.length,
      sourceErrors,
      fetchedCount,
      newArticlesCount,
      urlFilteredCount,
      publishedCount,
      junkCount,
      clustersCreated,
      clustersUpdated,
      clustersSynthesized,
      tokenUsage,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const tokenUsage = tracker.getTotals();
    console.error(`[pipeline] Run ${runId} FAILED:`, message);

    await db
      .update(pipelineRuns)
      .set({
        status: "FAILED",
        finishedAt: new Date(),
        fetchedCount,
        newArticlesCount,
        publishedCount,
        junkCount,
        clustersCreated,
        clustersUpdated,
        promptTokens: tokenUsage.promptTokens,
        completionTokens: tokenUsage.completionTokens,
        embeddingTokens: tokenUsage.embeddingTokens,
        errorSummary: message,
      })
      .where(eq(pipelineRuns.id, runId));

    throw err;
  } finally {
    global.__pipelineRunning = false;
  }
}

/**
 * Restore a HIDDEN_JUNK article back into the main feed:
 * Runs Step B2 CZ rewrite -> Step C embedding & 14-day clustering -> deterministic bestArticleId -> optional Step D synthesis.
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
  const threshold = getClusterThreshold();

  const excerpt = await fetchArticleInvertedPyramidExcerpt(article.url, 7);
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
        text: `Uživatel ručně obnovil tento článek (vždy nastav still_relevant=true).\n${excerpt ?? article.originalTitle}`,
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
    excerpt?.slice(0, 400) ||
    article.originalTitle;
  const factsCs = rewritten?.facts_cs.trim() || perexCs;
  const densityScore = rewritten?.density ?? 6;
  const storedFacts = formatStoredFacts(headlineCs, perexCs, factsCs);

  const embedding = await generateEmbedding({
    text: `${headlineCs}\n${perexCs}`,
    model: embeddingModel,
    tracker,
  });

  const nearest = await findNearestClusterInWindow(embedding, threshold);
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
        category: "Ostatní",
        embedding,
        bestArticleId: articleId,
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
      extractedFacts: storedFacts,
      informationDensityScore: densityScore,
    })
    .where(eq(articles.id, articleId));

  await recomputeClusterBestArticle(clusterId);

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
    `[pipeline] Restored junk article ${articleId} -> cluster ${clusterId} | api_calls=${tokens.apiCalls} tokens=${tokens.grandTotalTokens}`
  );

  return { articleId, clusterId };
}
