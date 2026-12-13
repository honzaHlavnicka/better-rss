import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import {
  userArticleStates,
  type UserArticleStateStatus,
} from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

const statePayloadSchema = z.union([
  z.object({
    status: z.enum(["UNREAD", "SEEN", "READ"]),
  }),
  z.object({
    isRead: z.boolean(),
  }),
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ clusterId: string }> }
) {
  const authResult = await requireApiUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  const { clusterId } = await context.params;

  try {
    const body = await request.json();
    const parsed = statePayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Neplatný stav článku (očekáváno UNREAD | SEEN | READ)." },
        { status: 400 }
      );
    }

    const nextStatus: UserArticleStateStatus =
      "status" in parsed.data
        ? parsed.data.status
        : parsed.data.isRead
          ? "READ"
          : "UNREAD";

    const readAt = nextStatus === "READ" ? new Date() : null;

    await db
      .insert(userArticleStates)
      .values({
        userId: user.id,
        clusterId,
        status: nextStatus,
        readAt,
      })
      .onConflictDoUpdate({
        target: [userArticleStates.userId, userArticleStates.clusterId],
        set: {
          status: nextStatus,
          readAt,
        },
      });

    return NextResponse.json({
      clusterId,
      status: nextStatus,
      isRead: nextStatus === "READ",
      readAt,
    });
  } catch (error) {
    console.error("[api/stories/read] PATCH failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se aktualizovat stav článku." },
      { status: 500 }
    );
  }
}
