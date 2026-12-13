import { describe, expect, it } from "vitest";
import { computeManualRefreshQuota } from "@/lib/refresh-quota";
import { generateReadablePassword } from "@/lib/settings";

describe("manual refresh quota & readable password generator", () => {
  const now = new Date("2026-12-13T12:00:00.000Z");

  it("allows ADMIN without cooldown even immediately after a completed run", () => {
    const recent = new Date("2026-12-13T11:55:00.000Z");
    const quota = computeManualRefreshQuota({
      role: "ADMIN",
      canManualRefresh: false,
      cooldownMinutes: 90,
      lastCompletedAt: recent,
      now,
    });
    expect(quota.canRefresh).toBe(true);
    expect(quota.isAdmin).toBe(true);
    expect(quota.inCooldown).toBe(false);
    expect(quota.retryAfterMinutes).toBe(0);
  });

  it("forbids USER when canManualRefresh is false", () => {
    const quota = computeManualRefreshQuota({
      role: "USER",
      canManualRefresh: false,
      cooldownMinutes: 90,
      lastCompletedAt: null,
      now,
    });
    expect(quota.canRefresh).toBe(false);
    expect(quota.inCooldown).toBe(false);
  });

  it("enforces global 90-minute cooldown for USER with canManualRefresh=true", () => {
    const eighteenMinAgo = new Date(now.getTime() - 18 * 60_000);
    const quota = computeManualRefreshQuota({
      role: "USER",
      canManualRefresh: true,
      cooldownMinutes: 90,
      lastCompletedAt: eighteenMinAgo,
      now,
    });
    expect(quota.canRefresh).toBe(true);
    expect(quota.inCooldown).toBe(true);
    expect(quota.minutesSinceLastRun).toBe(18);
    expect(quota.retryAfterMinutes).toBe(72);
    expect(quota.nextAvailableAt).toBe(
      new Date(eighteenMinAgo.getTime() + 90 * 60_000).toISOString()
    );
  });

  it("allows USER with canManualRefresh=true once cooldown has elapsed", () => {
    const ninetyOneMinAgo = new Date(now.getTime() - 91 * 60_000);
    const quota = computeManualRefreshQuota({
      role: "USER",
      canManualRefresh: true,
      cooldownMinutes: 90,
      lastCompletedAt: ninetyOneMinAgo,
      now,
    });
    expect(quota.canRefresh).toBe(true);
    expect(quota.inCooldown).toBe(false);
    expect(quota.retryAfterMinutes).toBe(0);
    expect(quota.nextAvailableAt).toBeNull();
  });

  it("generates strong human-readable passwords without ambiguous characters", () => {
    const pwd = generateReadablePassword();
    expect(pwd).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    expect(pwd).not.toMatch(/[0O1lI]/);
    expect(pwd.length).toBe(14);
  });
});
