import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { logUserActivity } from "@/lib/activity";
import { requireApiUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Zadejte současné heslo."),
    newPassword: z
      .string()
      .min(8, "Nové heslo musí mít alespoň 8 znaků.")
      .max(128, "Nové heslo je příliš dlouhé."),
    confirmPassword: z.string().min(1, "Potvrďte nové heslo."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Nová hesla se neshodují.",
    path: ["confirmPassword"],
  });

export async function POST(request: Request) {
  const authResult = await requireApiUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  try {
    const body = await request.json();
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Neplatné údaje." },
        { status: 400 }
      );
    }

    const [dbUser] = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    if (!dbUser) {
      return NextResponse.json(
        { error: "Účet nebyl nalezen." },
        { status: 404 }
      );
    }

    const currentValid = await bcrypt.compare(
      parsed.data.currentPassword,
      dbUser.passwordHash
    );
    if (!currentValid) {
      return NextResponse.json(
        { error: "Současné heslo není správné." },
        { status: 400 }
      );
    }

    const nextHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await db
      .update(users)
      .set({ passwordHash: nextHash })
      .where(eq(users.id, user.id));

    await logUserActivity({
      userId: user.id,
      eventType: "PASSWORD_CHANGE",
      path: "/api/account/password",
      detail: "Změna vlastního hesla",
      headers: request.headers,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/account/password] POST failed:", error);
    return NextResponse.json(
      { error: "Změna hesla se nezdařila." },
      { status: 500 }
    );
  }
}
