import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { userArticleStates } from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";

export async function POST() {
  const user = await requireSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
