import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userLists } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

const renameListSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Název seznamu nesmí být prázdný.")
    .max(80, "Název seznamu může mít max. 80 znaků."),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ listId: string }> }
) {
  const authResult = await requireApiUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  const { listId } = await context.params;

  try {
    const body = await request.json();
    const parsed = renameListSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Neplatný název seznamu." },
        { status: 400 }
      );
    }

    const updated = await db
      .update(userLists)
      .set({ name: parsed.data.name })
      .where(and(eq(userLists.id, listId), eq(userLists.userId, user.id)))
      .returning({
        id: userLists.id,
        name: userLists.name,
        createdAt: userLists.createdAt,
      });

    if (updated.length === 0) {
      return NextResponse.json(
        { error: "Seznam nebyl nalezen." },
        { status: 404 }
      );
    }

    return NextResponse.json({ list: updated[0] });
  } catch (error) {
    console.error("[api/lists/[listId]] PATCH failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se přejmenovat seznam." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ listId: string }> }
) {
  const authResult = await requireApiUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  const { listId } = await context.params;

  try {
    const deleted = await db
      .delete(userLists)
      .where(and(eq(userLists.id, listId), eq(userLists.userId, user.id)))
      .returning({ id: userLists.id });

    if (deleted.length === 0) {
      return NextResponse.json(
        { error: "Seznam nebyl nalezen." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deletedId: listId });
  } catch (error) {
    console.error("[api/lists/[listId]] DELETE failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se smazat seznam." },
      { status: 500 }
    );
  }
}
