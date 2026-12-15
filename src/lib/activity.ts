import { db } from "@/db";
import { userActivityLogs, type UserActivityEventType } from "@/db/schema";

interface HeaderGetter {
  get(name: string): string | null;
}

export interface ClientMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

function truncate(value: string | null | undefined, maxLen: number): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

export function extractClientMeta(headers: HeaderGetter | null | undefined): ClientMeta {
  if (!headers) {
    return { ipAddress: null, userAgent: null };
  }

  const cfIp = headers.get("cf-connecting-ip");
  const xff = headers.get("x-forwarded-for");
  const realIp = headers.get("x-real-ip");

  const rawIp =
    cfIp?.trim() ||
    xff?.split(",")[0]?.trim() ||
    realIp?.trim() ||
    null;

  return {
    ipAddress: truncate(rawIp, 64),
    userAgent: truncate(headers.get("user-agent"), 300),
  };
}

export async function logUserActivity(params: {
  userId: string;
  eventType: UserActivityEventType;
  path: string;
  detail?: string | null;
  headers?: HeaderGetter | null;
}): Promise<void> {
  try {
    const { ipAddress, userAgent } = extractClientMeta(params.headers);
    const safePath = truncate(params.path, 300) ?? "/";
    const safeDetail = truncate(params.detail, 300);

    await db.insert(userActivityLogs).values({
      userId: params.userId,
      eventType: params.eventType,
      path: safePath,
      detail: safeDetail,
      ipAddress,
      userAgent,
    });
  } catch (error) {
    console.error("[activity] Failed to record user activity:", error);
  }
}
