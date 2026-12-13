import { NextResponse } from "next/server";
import { desc, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  articles,
  pipelineRuns,
  sourceHealth,
  triageFeedback,
} from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import {
  RETRY_POLICY_SUMMARY,
  getModelConfig,
  getProviderForModel,
  hasGeminiApiKey,
  hasOpenAiApiKey,
} from "@/lib/ai/client";
import { JUNK_URL_PATTERNS, loadSourcesConfig } from "@/lib/sources";
import {
  PIPELINE_CONSTANTS,
  getAutoMergeThreshold,
  getGrayZoneThreshold,
  getMaxArticlesPerRun,
} from "@/lib/pipeline";

export const dynamic = "force-dynamic";

export async function GET() {
  const authResult = await requireApiUser({ requireSystem: true });
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;
  const isAdmin = user.role === "ADMIN";

  try {
    const now = Date.now();
    const since24h = new Date(now - 24 * 60 * 60 * 1000);
    const since7d = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const since30d = new Date(now - 30 * 24 * 60 * 60 * 1000);

    const [
      sourcesConfig,
      healthRows,
      runsRows,
      feedbackRows,
      articleCountsRow,
      token30dRow,
      perSourceArticleCounts,
    ] = await Promise.all([
      loadSourcesConfig(),
      db.select().from(sourceHealth),
      db
        .select()
        .from(pipelineRuns)
        .orderBy(desc(pipelineRuns.startedAt))
        .limit(30),
      isAdmin
        ? db
            .select()
            .from(triageFeedback)
            .orderBy(desc(triageFeedback.createdAt))
            .limit(100)
        : Promise.resolve([]),
      db
        .select({
          total: sql<number>`count(*)::int`,
          last24h: sql<number>`count(*) FILTER (WHERE ${articles.fetchedAt} >= ${since24h})::int`,
          last7d: sql<number>`count(*) FILTER (WHERE ${articles.fetchedAt} >= ${since7d})::int`,
          published: sql<number>`count(*) FILTER (WHERE ${articles.status} = 'PUBLISHED')::int`,
          junkUrl: sql<number>`count(*) FILTER (WHERE ${articles.status} = 'HIDDEN_JUNK' AND ${articles.rejectionReason} = 'url_filter')::int`,
          junkAi: sql<number>`count(*) FILTER (WHERE ${articles.status} = 'HIDDEN_JUNK' AND COALESCE(${articles.rejectionReason}, '') <> 'url_filter')::int`,
        })
        .from(articles),
      db
        .select({
          promptTokens: sql<number>`COALESCE(SUM(${pipelineRuns.promptTokens}), 0)::int`,
          cachedTokens: sql<number>`COALESCE(SUM(${pipelineRuns.cachedTokens}), 0)::int`,
          completionTokens: sql<number>`COALESCE(SUM(${pipelineRuns.completionTokens}), 0)::int`,
          embeddingTokens: sql<number>`COALESCE(SUM(${pipelineRuns.embeddingTokens}), 0)::int`,
          estimatedCostUsd: sql<number>`COALESCE(SUM(${pipelineRuns.estimatedCostUsd}), 0)::float8`,
          primaryRequests: sql<number>`COALESCE(SUM(${pipelineRuns.primaryRequests}), 0)::int`,
          fallbackRequests: sql<number>`COALESCE(SUM(${pipelineRuns.fallbackRequests}), 0)::int`,
          rateLimitWaits: sql<number>`COALESCE(SUM(${pipelineRuns.rateLimitWaits}), 0)::int`,
          runsCount: sql<number>`count(*)::int`,
        })
        .from(pipelineRuns)
        .where(gte(pipelineRuns.startedAt, since30d)),
      db
        .select({
          sourceId: articles.sourceId,
          published: sql<number>`count(*) FILTER (WHERE ${articles.status} = 'PUBLISHED')::int`,
          junk: sql<number>`count(*) FILTER (WHERE ${articles.status} = 'HIDDEN_JUNK')::int`,
        })
        .from(articles)
        .groupBy(articles.sourceId),
    ]);

    const healthById = new Map(healthRows.map((h) => [h.sourceId, h]));
    const dbCountsById = new Map(
      perSourceArticleCounts.map((c) => [c.sourceId, c])
    );

    const sources = sourcesConfig.map((src) => {
      const h = healthById.get(src.id);
      const dbCounts = dbCountsById.get(src.id);
      const consecutiveFailures = h?.consecutiveFailures ?? 0;
      const totalPublished = Math.max(
        h?.totalPublished ?? 0,
        dbCounts?.published ?? 0
      );
      const totalJunk = Math.max(h?.totalJunk ?? 0, dbCounts?.junk ?? 0);
      const totalFetched = Math.max(
        h?.totalFetched ?? 0,
        totalPublished + totalJunk
      );
      const processed = totalPublished + totalJunk;
      const junkRate =
        processed > 0 ? Math.round((totalJunk / processed) * 100) : 0;

      const status: "OK" | "WARN" | "ERROR" | "IDLE" =
        consecutiveFailures >= 3
          ? "ERROR"
          : consecutiveFailures >= 1
            ? "WARN"
            : h?.lastSuccessAt
              ? "OK"
              : "IDLE";

      return {
        id: src.id,
        name: src.name,
        type: src.type,
        rssOnly: Boolean(src.rssOnly),
        url: src.url,
        language: src.language,
        priority: src.priority,
        status,
        consecutiveFailures,
        lastAttemptAt: h?.lastAttemptAt ?? null,
        lastSuccessAt: h?.lastSuccessAt ?? null,
        lastError: h?.lastError ?? null,
        totalFetched,
        totalPublished,
        totalJunk,
        junkRate,
        totalErrors: h?.totalErrors ?? 0,
      };
    });

    const failingSourcesCount = sources.filter(
      (s) => s.status === "ERROR" || s.status === "WARN"
    ).length;
    const healthySourcesCount = sources.length - failingSourcesCount;

    const models = getModelConfig();
    const articleStats = articleCountsRow[0] ?? {
      total: 0,
      last24h: 0,
      last7d: 0,
      published: 0,
      junkUrl: 0,
      junkAi: 0,
    };
    const tokenStats = token30dRow[0] ?? {
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      embeddingTokens: 0,
      estimatedCostUsd: 0,
      primaryRequests: 0,
      fallbackRequests: 0,
      rateLimitWaits: 0,
      runsCount: 0,
    };

    const totalLlmReqs30d =
      tokenStats.primaryRequests + tokenStats.fallbackRequests;
    const freeSharePct =
      totalLlmReqs30d > 0
        ? Math.round((tokenStats.primaryRequests / totalLlmReqs30d) * 100)
        : 100;

    return NextResponse.json({
      isAdmin,
      summary: {
        articlesTotal: articleStats.total,
        articles24h: articleStats.last24h,
        articles7d: articleStats.last7d,
        publishedTotal: articleStats.published,
        junkAiTotal: articleStats.junkAi,
        junkUrlTotal: articleStats.junkUrl,
        tokens30d: {
          prompt: tokenStats.promptTokens,
          cached: tokenStats.cachedTokens,
          completion: tokenStats.completionTokens,
          embed: tokenStats.embeddingTokens,
          total:
            tokenStats.promptTokens +
            tokenStats.completionTokens +
            tokenStats.embeddingTokens,
          estimatedCostUsd: Number(tokenStats.estimatedCostUsd ?? 0),
          primaryRequests: tokenStats.primaryRequests,
          fallbackRequests: tokenStats.fallbackRequests,
          rateLimitWaits: tokenStats.rateLimitWaits,
          freeSharePct,
          runsCount: tokenStats.runsCount,
        },
        sourcesTotal: sources.length,
        sourcesHealthy: healthySourcesCount,
        sourcesFailing: failingSourcesCount,
      },
      sources,
      runs: runsRows.map((r) => ({
        id: r.id,
        startedAt: r.startedAt,
        finishedAt: r.finishedAt,
        durationMs: r.durationMs,
        status: r.status,
        trigger: r.trigger,
        stage: r.stage,
        progressText: r.progressText,
        sourcesTotal: r.sourcesTotal,
        sourcesFailed: r.sourcesFailed,
        fetchedCount: r.fetchedCount,
        newArticlesCount: r.newArticlesCount,
        urlFilteredCount: r.urlFilteredCount,
        publishedCount: r.publishedCount,
        junkCount: r.junkCount,
        clustersCreated: r.clustersCreated,
        clustersUpdated: r.clustersUpdated,
        promptTokens: r.promptTokens,
        cachedTokens: r.cachedTokens,
        completionTokens: r.completionTokens,
        embeddingTokens: r.embeddingTokens,
        estimatedCostUsd: r.estimatedCostUsd,
        primaryRequests: r.primaryRequests,
        fallbackRequests: r.fallbackRequests,
        rateLimitWaits: r.rateLimitWaits,
        providerBreakdownJson: r.providerBreakdownJson,
        errorMessage: r.errorMessage,
        detailsJson: r.detailsJson,
      })),
      config: {
        triageModel: models.triageModel,
        triageProvider: getProviderForModel(models.triageModel),
        rewriteModel: models.rewriteModel,
        rewriteProvider: getProviderForModel(models.rewriteModel),
        fallbackModel: models.fallbackModel,
        fallbackProvider: getProviderForModel(models.fallbackModel),
        embeddingModel: models.embeddingModel,
        embeddingProvider: getProviderForModel(models.embeddingModel),
        geminiConfigured: hasGeminiApiKey(),
        openaiConfigured: hasOpenAiApiKey(),
        retryPolicy: RETRY_POLICY_SUMMARY,
        triageBatchSize: PIPELINE_CONSTANTS.TRIAGE_CHUNK_SIZE,
        rewriteBatchSize: PIPELINE_CONSTANTS.REWRITE_CHUNK_SIZE,
        scrapeConcurrency: PIPELINE_CONSTANTS.SCRAPE_CONCURRENCY,
        maxArticlesPerRun: getMaxArticlesPerRun(),
        clusterThreshold: getAutoMergeThreshold(),
        grayZoneThreshold: getGrayZoneThreshold(),
        clusterWindowDays: PIPELINE_CONSTANTS.CLUSTER_WINDOW_DAYS,
        truncateNormalChars: PIPELINE_CONSTANTS.TRUNCATE_NORMAL_CHARS,
        truncateClickbaitChars: PIPELINE_CONSTANTS.TRUNCATE_CLICKBAIT_CHARS,
        skipB2CleanCsRule:
          "CZ zdroje s cb <= 3, fetch = false a úplným snippetem >= 100 zn.",
        urlFilterPatterns: JUNK_URL_PATTERNS.map((r) => r.source),
      },
      feedback: feedbackRows,
    });
  } catch (error) {
    console.error("[api/system] GET failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se načíst systémová data." },
      { status: 500 }
    );
  }
}
