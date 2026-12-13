import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, type AppSettings } from "@/db/schema";

export const DEFAULT_USER_REFRESH_COOLDOWN_MINUTES = 90;
export const MIN_USER_REFRESH_COOLDOWN_MINUTES = 5;
export const MAX_USER_REFRESH_COOLDOWN_MINUTES = 1440;

/**
 * Load the singleton app_settings row (id = 1), creating it idempotently if missing.
 */
export async function getAppSettings(): Promise<AppSettings> {
  const existing = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, 1))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  await db
    .insert(appSettings)
    .values({
      id: 1,
      registrationEnabled: false,
      userRefreshCooldownMinutes: DEFAULT_USER_REFRESH_COOLDOWN_MINUTES,
    })
    .onConflictDoNothing({ target: appSettings.id });

  const [created] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, 1))
    .limit(1);

  return (
    created ?? {
      id: 1,
      registrationEnabled: false,
      userRefreshCooldownMinutes: DEFAULT_USER_REFRESH_COOLDOWN_MINUTES,
      updatedAt: new Date(),
    }
  );
}

export async function updateAppSettings(patch: {
  registrationEnabled?: boolean;
  userRefreshCooldownMinutes?: number;
}): Promise<AppSettings> {
  const current = await getAppSettings();
  const nextReg =
    typeof patch.registrationEnabled === "boolean"
      ? patch.registrationEnabled
      : current.registrationEnabled;
  const nextCooldown =
    typeof patch.userRefreshCooldownMinutes === "number"
      ? Math.min(
          MAX_USER_REFRESH_COOLDOWN_MINUTES,
          Math.max(
            MIN_USER_REFRESH_COOLDOWN_MINUTES,
            Math.round(patch.userRefreshCooldownMinutes)
          )
        )
      : current.userRefreshCooldownMinutes;

  const [updated] = await db
    .update(appSettings)
    .set({
      registrationEnabled: nextReg,
      userRefreshCooldownMinutes: nextCooldown,
      updatedAt: new Date(),
    })
    .where(eq(appSettings.id, 1))
    .returning();

  return updated;
}

const PASSWORD_ALPHABET_LOWER = "abcdefghjkmnpqrstuvwxyz";
const PASSWORD_ALPHABET_UPPER = "ABCDEFGHJKMNPQRSTUVWXYZ";
const PASSWORD_ALPHABET_DIGITS = "23456789";
const PASSWORD_ALPHABET_ALL =
  PASSWORD_ALPHABET_LOWER + PASSWORD_ALPHABET_UPPER + PASSWORD_ALPHABET_DIGITS;

/**
 * Cryptographically secure, human-readable 14-character password (3 groups of 4 chars
 * separated by hyphens, omitting ambiguous characters 0/O/1/l/I).
 */
export function generateReadablePassword(): string {
  const chars: string[] = [
    PASSWORD_ALPHABET_UPPER[crypto.randomInt(PASSWORD_ALPHABET_UPPER.length)],
    PASSWORD_ALPHABET_LOWER[crypto.randomInt(PASSWORD_ALPHABET_LOWER.length)],
    PASSWORD_ALPHABET_DIGITS[crypto.randomInt(PASSWORD_ALPHABET_DIGITS.length)],
  ];
  while (chars.length < 12) {
    chars.push(
      PASSWORD_ALPHABET_ALL[crypto.randomInt(PASSWORD_ALPHABET_ALL.length)]
    );
  }
  // Fisher-Yates shuffle with crypto.randomInt
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return `${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}
