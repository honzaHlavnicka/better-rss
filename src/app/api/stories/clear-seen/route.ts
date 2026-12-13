import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { userArticleStates } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export async function POST() {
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
