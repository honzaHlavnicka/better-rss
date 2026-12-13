import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users, userLists } from "@/db/schema";
import { getAppSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

const registerSchema = z.object({
  email: z.string().email("Neplatný formát e-mailu"),
  name: z.string().trim().max(80, "Jméno je příliš dlouhé").optional(),
  password: z.string().min(8, "Heslo musí mít alespoň 8 znaků"),
});

export async function POST(request: Request) {
  try {
    const settings = await getAppSettings();
    if (!settings.registrationEnabled) {
      return NextResponse.json(
        { error: "Veřejná registrace nových účtů je aktuálně vypnutá." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Neplatné údaje" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const name = parsed.data.name?.trim() || null;

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json(
        { error: "Účet s tímto e-mailem již existuje." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const [created] = await db
      .insert(users)
      .values({
        email,
        name,
        passwordHash,
        role: "USER",
        isSuspended: false,
        canManualRefresh: false,
        canViewSystem: false,
      })
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
      });

    await db.insert(userLists).values({
      userId: created.id,
      name: "Přečíst později",
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    console.error("[auth/register] Failed:", error);
    return NextResponse.json(
      { error: "Registrace se nezdařila." },
      { status: 500 }
    );
  }
}
