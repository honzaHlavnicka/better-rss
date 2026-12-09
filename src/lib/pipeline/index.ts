import { and, cosineDistance, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  articles,
  pipelineRuns,
  storyClusters,
  type StoryCategory,
} from "@/db/schema";
import {
  loadSourcesConfig,
  fetchSourceItems,
  fetchArticleInvertedPyramidExcerpt,
  type RawFeedItem,
} from "@/lib/sources";
import {
  TokenUsageTracker,
  generateEmbedding,
  generateStructuredJson,
  getModelConfig,
} from "@/lib/ai/client";
import {
  FACT_EXTRACTION_B2_SYSTEM_PROMPT,
  REWRITE_D_SYSTEM_PROMPT,
  TRIAGE_B1_SYSTEM_PROMPT,
  factExtractionB2Schema,
  rewriteDSchema,
  triageB1Schema,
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
  publishedCount: number;
  junkCount: number;
  clustersCreated: number;
  clustersUpdated: number;
  tokenUsage: ReturnType<TokenUsageTracker["getTotals"]>;
}

declare global {
  // eslint-disable-next-line no-var
  var __pipelineRunning: boolean | undefined;
}

const DEFAULT_CLUSTER_THRESHOLD = 0.84;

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

/**
 * Find the closest existing StoryCluster across the ENTIRE database (no time limit)
 * using pgvector cosine similarity.
 */
async function findNearestCluster(embedding: number[]): Promise<{
  id: string;
  embedding: number[];
  category: string;
  similarity: number;
} | null> {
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
 * Step D: Rewrite cluster headline + inverted-pyramid perex in Czech and select bestArticleId.
 */
async function rewriteAndFinalizeCluster(
  clusterId: string,
  tracker: TokenUsageTracker
): Promise<void> {
  const { rewriteModel } = getModelConfig();

  const clusterArticles = await db
    .select()
    .from(articles)
    .where(
      and(eq(articles.clusterId, clusterId), eq(articles.status, "PUBLISHED"))
    );

  if (clusterArticles.length === 0) return;

  const bestArticleId = selectBestArticleId(
    clusterArticles.map((a) => ({
      id: a.id,
      sourcePriority: a.sourcePriority,
      informationDensityScore: a.informationDensityScore,
      language: a.language,
      publishedAt: a.publishedAt,
    }))
  );

  const factsPayload = clusterArticles
    .map(
      (a, idx) =>
        `Zdroj ${idx + 1}: ${a.sourceName} (priorita ${a.sourcePriority}/10, hustota informací ${a.informationDensityScore ?? 5}/10)\nPůvodní titulek: ${a.originalTitle}\nExtrahovaná fakta:\n${a.extractedFacts ?? a.originalTitle}`
    )
    .join("\n\n---\n\n");

  const rewritten = await generateStructuredJson({
    stage: "rewriteD",
    model: rewriteModel,
    systemPrompt: REWRITE_D_SYSTEM_PROMPT,
    userPrompt: `Vytvoř věcný český nadpis a perex (obrácená pyramida) z těchto faktů:\n\n${factsPayload}`,
    schema: rewriteDSchema,
    tracker,
  });

  const [existingCluster] = await db
    .select({ category: storyClusters.category })
    .from(storyClusters)
    .where(eq(storyClusters.id, clusterId))
    .limit(1);

  // Preserve "Praha 6 & Praha" if already classified as local Prague/Praha 6
  const finalCategory: string =
    existingCluster?.category === "Praha 6 & Praha"
      ? "Praha 6 & Praha"
      : rewritten.category ?? existingCluster?.category ?? "Ostatní";

  await db
    .update(storyClusters)
    .set({
      headlineCs: rewritten.headline_cs.trim(),
      perexCs: rewritten.perex_cs.trim(),
      category: finalCategory,
      bestArticleId,
      updatedAt: new Date(),
    })
    .where(eq(storyClusters.id, clusterId));
}

/**
 * Full 4-stage token-efficient news aggregation pipeline.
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
      publishedCount: 0,
      junkCount: 0,
      clustersCreated: 0,
      clustersUpdated: 0,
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
  let publishedCount = 0;
  let junkCount = 0;
  let clustersCreated = 0;
  let clustersUpdated = 0;

  try {
    const { triageModel, embeddingModel } = getModelConfig();
    const threshold = getClusterThreshold();
    const maxPerRun = getMaxArticlesPerRun();

    // =========================================================================
    // KROK A: Stažení seznamu článků a deduplikace URL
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

    // Batch URL deduplication against DB
    const existingUrls = new Set<string>();
    const urlList = allRawItems.map((i) => i.url);
    const chunkSize = 200;
    for (let i = 0; i < urlList.length; i += chunkSize) {
      const slice = urlList.slice(i, i + chunkSize);
      const rows = await db
        .select({ url: articles.url })
        .from(articles)
        .where(inArray(articles.url, slice));
      for (const r of rows) {
        existingUrls.add(r.url);
      }
    }

    // Prioritize higher-priority & newer items if capping per run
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
    console.log(
      `[pipeline] Step A done: ${fetchedCount} fetched from ${sources.length} sources, ${newArticlesCount} new unseen URLs.`
    );

    // =========================================================================
    // KROK B1 + B2: Triage a extrakce faktů (s paralelismem)
    // =========================================================================
    interface ReadyForCluster {
      item: RawFeedItem;
      extractedFacts: string;
      informationDensityScore: number;
      category: StoryCategory;
    }

    const readyForClustering: ReadyForCluster[] = [];

    await runWithConcurrency(unseenItems, 4, async (item) => {
      try {
        // --- Krok B1: Levná triage jen z titulku a RSS popisu (~80-120 tokenů) ---
        const compactSnippet = item.rssSnippet.slice(0, 350);
        const triage = await generateStructuredJson({
          stage: "triageB1",
          model: triageModel,
          systemPrompt: TRIAGE_B1_SYSTEM_PROMPT,
          userPrompt: JSON.stringify({
            sourceName: item.sourceName,
            originalTitle: item.originalTitle,
            rssSnippet: compactSnippet,
          }),
          schema: triageB1Schema,
          tracker,
        });

        if (!triage.is_relevant) {
          await db
            .insert(articles)
            .values({
              sourceId: item.sourceId,
              sourceName: item.sourceName,
              sourcePriority: item.sourcePriority,
              originalTitle: item.originalTitle,
              url: item.url,
              language: item.language,
              status: "HIDDEN_JUNK",
              rejectionReason:
                triage.rejection_reason?.trim() ||
                "Vyřazeno v rychlé triáži jako nerelevantní.",
              publishedAt: item.publishedAt,
            })
            .onConflictDoNothing({ target: articles.url });
          junkCount += 1;
          return;
        }

        // --- Krok B2: Stažení úvodu (obrácená pyramida) a extrakce faktů ---
        let excerpt = item.rssSnippet;
        const snippetSufficient =
          !triage.needs_full_text && item.rssSnippet.length >= 160;

        if (!snippetSufficient) {
          const downloaded = await fetchArticleInvertedPyramidExcerpt(
            item.url,
            triage.clickbait_score,
            item.contentSelector
          );
          if (downloaded && downloaded.length > excerpt.length) {
            excerpt = downloaded;
          }
        }

        const factsResult = await generateStructuredJson({
          stage: "factsB2",
          model: triageModel,
          systemPrompt: FACT_EXTRACTION_B2_SYSTEM_PROMPT,
          userPrompt: `Zdroj: ${item.sourceName} (jazyk: ${item.language})\nPůvodní titulek: ${item.originalTitle}\nClickbait skóre: ${triage.clickbait_score}/10\n\nÚryvek článku:\n${excerpt || item.originalTitle}`,
          schema: factExtractionB2Schema,
          tracker,
        });

        if (factsResult.is_actually_junk) {
          await db
            .insert(articles)
            .values({
              sourceId: item.sourceId,
              sourceName: item.sourceName,
              sourcePriority: item.sourcePriority,
              originalTitle: item.originalTitle,
              url: item.url,
              language: item.language,
              status: "HIDDEN_JUNK",
              rejectionReason:
                factsResult.rejection_reason?.trim() ||
                "Vyřazeno po kontrole obsahu (clickbait / nízká informační hodnota).",
              publishedAt: item.publishedAt,
            })
            .onConflictDoNothing({ target: articles.url });
          junkCount += 1;
          return;
        }

        const finalCategory: StoryCategory =
          triage.category === "Praha 6 & Praha"
            ? "Praha 6 & Praha"
            : factsResult.category ?? triage.category;

        readyForClustering.push({
          item,
          extractedFacts: factsResult.extracted_facts.trim(),
          informationDensityScore: factsResult.information_density_score,
          category: finalCategory,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(
          `[pipeline] Failed processing article ${item.url}:`,
          message
        );
      }
    });

    // =========================================================================
    // KROK C: Vektorové slučování témat (sekvenčně, aby se nové články ze stejného
    // běhu korektně sloučily i navzájem do stejného StoryCluster)
    // =========================================================================
    const touchedClusterIds = new Set<string>();

    for (const candidate of readyForClustering) {
      try {
        const embedding = await generateEmbedding({
          text: candidate.extractedFacts,
          model: embeddingModel,
          tracker,
        });

        const nearest = await findNearestCluster(embedding);
        let clusterId: string;

        if (nearest && nearest.similarity >= threshold) {
          clusterId = nearest.id;

          const existingCountRows = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(articles)
            .where(
              and(
                eq(articles.clusterId, clusterId),
                eq(articles.status, "PUBLISHED")
              )
            );
          const existingCount = existingCountRows[0]?.count ?? 1;

          const updatedEmbedding = blendAndNormalizeEmbeddings(
            nearest.embedding,
            embedding,
            existingCount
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
            .where(eq(storyClusters.id, clusterId));

          if (!touchedClusterIds.has(clusterId)) {
            clustersUpdated += 1;
          }
        } else {
          const [createdCluster] = await db
            .insert(storyClusters)
            .values({
              headlineCs: candidate.item.originalTitle,
              perexCs: candidate.extractedFacts,
              category: candidate.category,
              embedding,
            })
            .returning({ id: storyClusters.id });

          clusterId = createdCluster.id;
          clustersCreated += 1;
        }

        const inserted = await db
          .insert(articles)
          .values({
            clusterId,
            sourceId: candidate.item.sourceId,
            sourceName: candidate.item.sourceName,
            sourcePriority: candidate.item.sourcePriority,
            originalTitle: candidate.item.originalTitle,
            url: candidate.item.url,
            language: candidate.item.language,
            status: "PUBLISHED",
            extractedFacts: candidate.extractedFacts,
            informationDensityScore: candidate.informationDensityScore,
            publishedAt: candidate.item.publishedAt,
          })
          .onConflictDoNothing({ target: articles.url })
          .returning({ id: articles.id });

        if (inserted.length > 0) {
          publishedCount += 1;
          touchedClusterIds.add(clusterId);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(
          `[pipeline] Step C failed for ${candidate.item.url}:`,
          message
        );
      }
    }

    // =========================================================================
    // KROK D: Anti-clickbait přepis a výběr nejlepšího zdroje
    // =========================================================================
    await runWithConcurrency(
      Array.from(touchedClusterIds),
      3,
      async (clusterId) => {
        try {
          await rewriteAndFinalizeCluster(clusterId, tracker);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error(
            `[pipeline] Step D rewrite failed for cluster ${clusterId}:`,
            message
          );
        }
      }
    );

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
      `[pipeline] Run ${runId} COMPLETED in ${durationMs}ms | published=${publishedCount} junk=${junkCount} clusters(+${clustersCreated}/~${clustersUpdated}) | tokens(prompt=${tokenUsage.promptTokens}, completion=${tokenUsage.completionTokens}, embed=${tokenUsage.embeddingTokens}, total=${tokenUsage.grandTotalTokens})`
    );

    return {
      runId,
      status: "COMPLETED",
      durationMs,
      sourcesChecked: sources.length,
      sourceErrors,
      fetchedCount,
      newArticlesCount,
      publishedCount,
      junkCount,
      clustersCreated,
      clustersUpdated,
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
 * Runs Step B2 (if needed) -> Step C (vector clustering) -> Step D (rewrite).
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

  let extractedFacts = article.extractedFacts;
  let densityScore = article.informationDensityScore ?? 6;
  let category: StoryCategory = "Ostatní";

  if (!extractedFacts) {
    const excerpt = await fetchArticleInvertedPyramidExcerpt(article.url, 7);
    const factsResult = await generateStructuredJson({
      stage: "factsB2",
      model: triageModel,
      systemPrompt: FACT_EXTRACTION_B2_SYSTEM_PROMPT,
      userPrompt: `Uživatel ručně obnovil tento článek, NEVYŘAZUJ HO (nastav is_actually_junk: false).\nZdroj: ${article.sourceName} (jazyk: ${article.language})\nPůvodní titulek: ${article.originalTitle}\n\nÚryvek:\n${excerpt ?? article.originalTitle}`,
      schema: factExtractionB2Schema,
      tracker,
    });
    extractedFacts = factsResult.extracted_facts.trim();
    densityScore = factsResult.information_density_score;
    if (factsResult.category) category = factsResult.category;
  }

  const embedding = await generateEmbedding({
    text: extractedFacts,
    model: embeddingModel,
    tracker,
  });

  const nearest = await findNearestCluster(embedding);
  let clusterId: string;

  if (nearest && nearest.similarity >= threshold) {
    clusterId = nearest.id;
    await db
      .update(storyClusters)
      .set({ updatedAt: new Date() })
      .where(eq(storyClusters.id, clusterId));
  } else {
    const [created] = await db
      .insert(storyClusters)
      .values({
        headlineCs: article.originalTitle,
        perexCs: extractedFacts,
        category,
        embedding,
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
      extractedFacts,
      informationDensityScore: densityScore,
    })
    .where(eq(articles.id, articleId));

  await rewriteAndFinalizeCluster(clusterId, tracker);

  const tokens = tracker.getTotals();
  console.log(
    `[pipeline] Restored junk article ${articleId} -> cluster ${clusterId} | tokens=${tokens.grandTotalTokens}`
  );

  return { articleId, clusterId };
}
