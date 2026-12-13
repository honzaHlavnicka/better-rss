import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userListItems, userLists } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

const itemSchema = z.object({
  clusterId: z.string().min(1),
});

async function assertListOwner(listId: string, userId: string): Promise<boolean> {
  const [list] = await db
    .select({ id: userLists.id })
    .from(userLists)
    .where(and(eq(userLists.id, listId), eq(userLists.userId, userId)))
    .limit(1);
  return Boolean(list);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ listId: string }> }
) {
  const authResult = await requireApiUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  const { listId } = await context.params;
  if (!(await assertListOwner(listId, user.id))) {
    return NextResponse.json(
      { error: "Seznam nebyl nalezen." },
      { status: 404 }
    );
  }

  try {
    const body = await request.json();
    const parsed = itemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Chybí clusterId." },
        { status: 400 }
      );
    }

    await db
      .insert(userListItems)
      .values({
        listId,
        clusterId: parsed.data.clusterId,
      })
      .onConflictDoNothing();

    return NextResponse.json({ listId, clusterId: parsed.data.clusterId });
  } catch (error) {
    console.error("[api/lists/items] POST failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se uložit článek do seznamu." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ listId: string }> }
) {
  const authResult = await requireApiUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  const { listId } = await context.params;
  if (!(await assertListOwner(listId, user.id))) {
    return NextResponse.json(
      { error: "Seznam nebyl nalezen." },
      { status: 404 }
    );
  }

  try {
    const body = await request.json();
    const parsed = itemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Chybí clusterId." },
        { status: 400 }
      );
    }

    await db
      .delete(userListItems)
      .where(
        and(
          eq(userListItems.listId, listId),
          eq(userListItems.clusterId, parsed.data.clusterId)
        )
      );

    return NextResponse.json({
      listId,
      clusterId: parsed.data.clusterId,
      removed: true,
    });
  } catch (error) {
    console.error("[api/lists/items] DELETE failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se odebrat článek ze seznamu." },
      { status: 500 }
    );
  }
}
