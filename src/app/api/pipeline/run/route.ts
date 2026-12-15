import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { pipelineRuns } from "@/db/schema";
import { logUserActivity } from "@/lib/activity";
import { requireApiUser } from "@/lib/auth";
import {
  cleanupStaleRunningRuns,
  startNewsPipelineAsync,
} from "@/lib/pipeline";
import { getManualRefreshQuota } from "@/lib/refresh-quota";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const authResult = await requireApiUser({ requireManualRefresh: true });
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  try {
    await cleanupStaleRunningRuns();

    // If a pipeline run is already actively RUNNING, return its runId (no duplicate run)
    const [activeRun] = await db
      .select({ id: pipelineRuns.id })
      .from(pipelineRuns)
      .where(eq(pipelineRuns.status, "RUNNING"))
      .orderBy(desc(pipelineRuns.startedAt))
      .limit(1);

    if (activeRun) {
      return NextResponse.json(
        { runId: activeRun.id, status: "ALREADY_RUNNING" },
        { status: 202 }
      );
    }

    // Enforce global cooldown for non-ADMIN users with canManualRefresh
    const quota = await getManualRefreshQuota(user);
    if (quota.inCooldown) {
      await logUserActivity({
        userId: user.id,
        eventType: "MANUAL_REFRESH",
        path: "/api/pipeline/run",
        detail: `Cooldown (zbývá ${quota.retryAfterMinutes} min)`,
        headers: request.headers,
      });
      return NextResponse.json(
        {
          error: `Zprávy byly nedávno aktualizovány. Další ruční aktualizace bude možná za ${quota.retryAfterMinutes} min.`,
          retryAfterMinutes: quota.retryAfterMinutes,
          nextAvailableAt: quota.nextAvailableAt,
          lastRunAt: quota.lastRunAt,
        },
        { status: 429 }
      );
    }

    const result = await startNewsPipelineAsync("manual");
    await logUserActivity({
      userId: user.id,
      eventType: "MANUAL_REFRESH",
      path: "/api/pipeline/run",
      detail: "Spuštěna ruční aktualizace",
      headers: request.headers,
    });
    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Spuštění pipeline se nezdařilo.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
