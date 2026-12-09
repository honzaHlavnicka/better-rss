import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { userArticleStates } from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";

const readSchema = z.object({
  isRead: z.boolean(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ clusterId: string }> }
) {
  const user = await requireSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { clusterId } = await context.params;

  try {
    const body = await request.json();
    const parsed = readSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Neplatný parametr isRead." },
        { status: 400 }
      );
    }

    const readAt = parsed.data.isRead ? new Date() : null;

    await db
      .insert(userArticleStates)
      .values({
        userId: user.id,
        clusterId,
        isRead: parsed.data.isRead,
        readAt,
      })
      .onConflictDoUpdate({
        target: [userArticleStates.userId, userArticleStates.clusterId],
        set: {
          isRead: parsed.data.isRead,
          readAt,
        },
      });

    return NextResponse.json({
      clusterId,
      isRead: parsed.data.isRead,
      readAt,
    });
  } catch (error) {
    console.error("[api/stories/read] PATCH failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se aktualizovat stav přečtení." },
      { status: 500 }
    );
  }
}
