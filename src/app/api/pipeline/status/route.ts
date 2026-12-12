import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { pipelineRuns } from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";
import { cleanupStaleRunningRuns } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const runId = searchParams.get("runId");

  try {
    await cleanupStaleRunningRuns();

    const rows = runId
      ? await db
          .select()
          .from(pipelineRuns)
          .where(eq(pipelineRuns.id, runId))
          .limit(1)
      : await db
          .select()
          .from(pipelineRuns)
          .orderBy(desc(pipelineRuns.startedAt))
          .limit(1);

    const run = rows[0] ?? null;

    return NextResponse.json({
      run: run
        ? {
            id: run.id,
            status: run.status,
            trigger: run.trigger,
            stage: run.stage,
            progressText: run.progressText,
            startedAt: run.startedAt,
            finishedAt: run.finishedAt,
            durationMs: run.durationMs,
            fetchedCount: run.fetchedCount,
            newArticlesCount: run.newArticlesCount,
            urlFilteredCount: run.urlFilteredCount,
            publishedCount: run.publishedCount,
            junkCount: run.junkCount,
            clustersCreated: run.clustersCreated,
            clustersUpdated: run.clustersUpdated,
            promptTokens: run.promptTokens,
            cachedTokens: run.cachedTokens,
            completionTokens: run.completionTokens,
            embeddingTokens: run.embeddingTokens,
            estimatedCostUsd: run.estimatedCostUsd,
            errorMessage: run.errorMessage,
          }
        : null,
    });
  } catch (error) {
    console.error("[api/pipeline/status] GET failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se načíst stav pipeline." },
      { status: 500 }
    );
  }
}
