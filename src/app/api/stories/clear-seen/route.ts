import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { userArticleStates } from "@/db/schema";
import { logUserActivity } from "@/lib/activity";
import { requireApiUser } from "@/lib/auth";

export async function POST(request: Request) {
  const authResult = await requireApiUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  try {
    const updated = await db
      .update(userArticleStates)
      .set({
        status: "READ",
        readAt: new Date(),
      })
      .where(
        and(
          eq(userArticleStates.userId, user.id),
          eq(userArticleStates.status, "SEEN")
        )
      )
      .returning({ clusterId: userArticleStates.clusterId });

    if (updated.length > 0) {
      await logUserActivity({
        userId: user.id,
        eventType: "CLEAR_SEEN",
        path: "/api/stories/clear-seen",
        detail: `Uklizeno viděných: ${updated.length}`,
        headers: request.headers,
      });
    }

    return NextResponse.json({
      clearedCount: updated.length,
      clearedIds: updated.map((u) => u.clusterId),
    });
  } catch (error) {
    console.error("[api/stories/clear-seen] POST failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se uklidit viděné události." },
      { status: 500 }
    );
  }
}
