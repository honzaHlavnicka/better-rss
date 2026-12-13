import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import { generateReadablePassword } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ userId: string }> }
) {
  const authResult = await requireApiUser({ requireAdmin: true });
  if (authResult.errorResponse) return authResult.errorResponse;

  const { userId } = await context.params;

  try {
    const [existing] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Uživatel nebyl nalezen." },
        { status: 404 }
      );
    }

    const newPassword = generateReadablePassword();
    const passwordHash = await bcrypt.hash(newPassword, 12);

    await db
      .update(users)
      .set({ passwordHash })
      .where(eq(users.id, userId));

    return NextResponse.json({
      ok: true,
      userId: existing.id,
      email: existing.email,
      generatedPassword: newPassword,
    });
  } catch (error) {
    console.error("[api/admin/users/reset-password] POST failed:", error);
    return NextResponse.json(
      { error: "Reset hesla se nezdařil." },
      { status: 500 }
    );
  }
}
