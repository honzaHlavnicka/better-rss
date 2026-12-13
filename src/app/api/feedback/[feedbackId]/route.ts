import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { triageFeedback } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ feedbackId: string }> }
) {
  const authResult = await requireApiUser({ requireAdmin: true });
  if (authResult.errorResponse) return authResult.errorResponse;

  const { feedbackId } = await context.params;

  try {
    const deleted = await db
      .delete(triageFeedback)
      .where(eq(triageFeedback.id, feedbackId))
      .returning({ id: triageFeedback.id });

    if (deleted.length === 0) {
      return NextResponse.json(
        { error: "Záznam zpětné vazby nebyl nalezen." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, id: feedbackId });
  } catch (error) {
    console.error("[api/feedback/[feedbackId]] DELETE failed:", error);
    return NextResponse.json(
      { error: "Smazání zpětné vazby se nezdařilo." },
      { status: 500 }
    );
  }
}
