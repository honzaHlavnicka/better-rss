import { NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userListItems, userLists } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const createListSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Název seznamu nesmí být prázdný.")
    .max(80, "Název seznamu může mít max. 80 znaků."),
});

export async function GET() {
  const authResult = await requireApiUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  try {
    const lists = await db
      .select({
        id: userLists.id,
        name: userLists.name,
        createdAt: userLists.createdAt,
        itemCount: sql<number>`count(${userListItems.clusterId})::int`,
      })
      .from(userLists)
      .leftJoin(userListItems, eq(userListItems.listId, userLists.id))
      .where(eq(userLists.userId, user.id))
      .groupBy(userLists.id)
      .orderBy(asc(userLists.createdAt));

    return NextResponse.json({ lists });
  } catch (error) {
    console.error("[api/lists] GET failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se načíst seznamy." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const authResult = await requireApiUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  try {
    const body = await request.json();
    const parsed = createListSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Neplatný název seznamu." },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(userLists)
      .values({
        userId: user.id,
        name: parsed.data.name,
      })
      .returning({
        id: userLists.id,
        name: userLists.name,
        createdAt: userLists.createdAt,
      });

    return NextResponse.json(
      { list: { ...created, itemCount: 0 } },
      { status: 201 }
    );
  } catch (error) {
    console.error("[api/lists] POST failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se vytvořit seznam." },
      { status: 500 }
    );
  }
}
