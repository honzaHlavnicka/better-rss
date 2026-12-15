import { NextResponse } from "next/server";
import { and, count, desc, eq, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { userActivityLogs, users } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const VALID_EVENT_TYPES = new Set([
  "PAGE_VIEW",
  "LOGIN",
  "FEED_VIEW",
  "MANUAL_REFRESH",
  "CLEAR_SEEN",
  "PASSWORD_CHANGE",
]);

export async function GET(request: Request) {
  const authResult = await requireApiUser({ requireAdmin: true });
  if (authResult.errorResponse) return authResult.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId")?.trim() || null;
    const eventType = searchParams.get("eventType")?.trim() || null;
    const rawLimit = Number(searchParams.get("limit") ?? 50);
    const rawOffset = Number(searchParams.get("offset") ?? 0);

    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200)
      : 50;
    const offset = Number.isFinite(rawOffset)
      ? Math.max(Math.trunc(rawOffset), 0)
      : 0;

    const conditions: SQL[] = [];
    if (userId) {
      conditions.push(eq(userActivityLogs.userId, userId));
    }
    if (eventType && VALID_EVENT_TYPES.has(eventType)) {
      conditions.push(eq(userActivityLogs.eventType, eventType));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, totalRows] = await Promise.all([
      db
        .select({
          id: userActivityLogs.id,
          userId: userActivityLogs.userId,
          userEmail: users.email,
          userName: users.name,
          eventType: userActivityLogs.eventType,
          path: userActivityLogs.path,
          detail: userActivityLogs.detail,
          ipAddress: userActivityLogs.ipAddress,
          userAgent: userActivityLogs.userAgent,
          createdAt: userActivityLogs.createdAt,
        })
        .from(userActivityLogs)
        .innerJoin(users, eq(userActivityLogs.userId, users.id))
        .where(whereClause)
        .orderBy(desc(userActivityLogs.createdAt))
        .limit(limit + 1)
        .offset(offset),
      db
        .select({ value: count() })
        .from(userActivityLogs)
        .where(whereClause),
    ]);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const total = Number(totalRows[0]?.value ?? 0);

    return NextResponse.json({
      logs: items.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
      hasMore,
    });
  } catch (error) {
    console.error("[api/admin/activity] GET failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se načíst log aktivity uživatelů." },
      { status: 500 }
    );
  }
}
