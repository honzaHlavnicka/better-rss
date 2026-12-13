import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { pipelineRuns } from "@/db/schema";
import type { SessionUser } from "./auth";
import { getAppSettings } from "./settings";

export interface ManualRefreshQuota {
  canRefresh: boolean;
  isAdmin: boolean;
  inCooldown: boolean;
  cooldownMinutes: number;
  lastRunAt: string | null;
  minutesSinceLastRun: number | null;
  retryAfterMinutes: number;
  nextAvailableAt: string | null;
}

/**
 * Pure calculation for global manual refresh cooldown so it is easy to unit test.
 */
export function computeManualRefreshQuota(params: {
  role: "ADMIN" | "USER";
  canManualRefresh: boolean;
  cooldownMinutes: number;
  lastCompletedAt: Date | null;
  now?: Date;
}): ManualRefreshQuota {
  const now = params.now ?? new Date();
  const isAdmin = params.role === "ADMIN";

  if (isAdmin) {
    return {
      canRefresh: true,
      isAdmin: true,
      inCooldown: false,
      cooldownMinutes: params.cooldownMinutes,
      lastRunAt: params.lastCompletedAt?.toISOString() ?? null,
      minutesSinceLastRun: params.lastCompletedAt
        ? Math.max(
            0,
            Math.floor(
              (now.getTime() - params.lastCompletedAt.getTime()) / 60_000
            )
          )
        : null,
      retryAfterMinutes: 0,
      nextAvailableAt: null,
    };
  }

  if (!params.canManualRefresh) {
    return {
      canRefresh: false,
      isAdmin: false,
      inCooldown: false,
      cooldownMinutes: params.cooldownMinutes,
      lastRunAt: params.lastCompletedAt?.toISOString() ?? null,
      minutesSinceLastRun: null,
      retryAfterMinutes: 0,
      nextAvailableAt: null,
    };
  }

  if (!params.lastCompletedAt) {
    return {
      canRefresh: true,
      isAdmin: false,
      inCooldown: false,
      cooldownMinutes: params.cooldownMinutes,
      lastRunAt: null,
      minutesSinceLastRun: null,
      retryAfterMinutes: 0,
      nextAvailableAt: null,
    };
  }

  const cooldownMs = params.cooldownMinutes * 60_000;
  const elapsedMs = Math.max(0, now.getTime() - params.lastCompletedAt.getTime());
  const minutesSinceLastRun = Math.floor(elapsedMs / 60_000);

  if (elapsedMs < cooldownMs) {
    const remainingMs = cooldownMs - elapsedMs;
    const retryAfterMinutes = Math.max(1, Math.ceil(remainingMs / 60_000));
    const nextAvailableAt = new Date(
      params.lastCompletedAt.getTime() + cooldownMs
    ).toISOString();

    return {
      canRefresh: true,
      isAdmin: false,
      inCooldown: true,
      cooldownMinutes: params.cooldownMinutes,
      lastRunAt: params.lastCompletedAt.toISOString(),
      minutesSinceLastRun,
      retryAfterMinutes,
      nextAvailableAt,
    };
  }

  return {
    canRefresh: true,
    isAdmin: false,
    inCooldown: false,
    cooldownMinutes: params.cooldownMinutes,
    lastRunAt: params.lastCompletedAt.toISOString(),
    minutesSinceLastRun,
    retryAfterMinutes: 0,
    nextAvailableAt: null,
  };
}

/**
 * Evaluate manual refresh permission + global cooldown against PostgreSQL.
 */
export async function getManualRefreshQuota(
  user: Pick<SessionUser, "role" | "canManualRefresh">
): Promise<ManualRefreshQuota> {
  const [settings, lastCompletedRows] = await Promise.all([
    getAppSettings(),
    db
      .select({ finishedAt: pipelineRuns.finishedAt })
      .from(pipelineRuns)
      .where(
        and(
          eq(pipelineRuns.status, "COMPLETED"),
          isNotNull(pipelineRuns.finishedAt)
        )
      )
      .orderBy(desc(pipelineRuns.finishedAt))
      .limit(1),
  ]);

  const lastCompletedAt = lastCompletedRows[0]?.finishedAt ?? null;

  return computeManualRefreshQuota({
    role: user.role,
    canManualRefresh: user.canManualRefresh,
    cooldownMinutes: settings.userRefreshCooldownMinutes,
    lastCompletedAt,
  });
}
