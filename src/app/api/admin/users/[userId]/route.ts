import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const patchUserSchema = z.object({
  name: z.string().trim().max(80).nullable().optional(),
  role: z.enum(["ADMIN", "USER"]).optional(),
  isSuspended: z.boolean().optional(),
  canManualRefresh: z.boolean().optional(),
  canViewSystem: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ userId: string }> }
) {
  const authResult = await requireApiUser({ requireAdmin: true });
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user: adminUser } = authResult;

  const { userId } = await context.params;

  try {
    const body = await request.json();
    const parsed = patchUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Neplatná úprava účtu." },
        { status: 400 }
      );
    }

    const patch = parsed.data;

    // Hard server-side self-protection for the currently signed-in admin
    if (userId === adminUser.id) {
      if (patch.isSuspended === true) {
        return NextResponse.json(
          { error: "Administrátor nemůže pozastavit vlastní účet." },
          { status: 400 }
        );
      }
      if (patch.role && patch.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Administrátor si nemůže odebrat roli ADMIN." },
          { status: 400 }
        );
      }
    }

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Uživatel nebyl nalezen." },
        { status: 404 }
      );
    }

    const updateValues: Partial<typeof users.$inferInsert> = {};
    if (patch.name !== undefined) {
      updateValues.name = patch.name?.trim() || null;
    }
    if (patch.role !== undefined) {
      updateValues.role = patch.role;
      // Grant operational flags automatically when promoting to ADMIN
      if (patch.role === "ADMIN") {
        updateValues.canManualRefresh = true;
        updateValues.canViewSystem = true;
      }
    }
    if (patch.isSuspended !== undefined) {
      updateValues.isSuspended = patch.isSuspended;
    }
    if (patch.canManualRefresh !== undefined) {
      updateValues.canManualRefresh = patch.canManualRefresh;
    }
    if (patch.canViewSystem !== undefined) {
      updateValues.canViewSystem = patch.canViewSystem;
    }

    const [updated] = await db
      .update(users)
      .set(updateValues)
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        isSuspended: users.isSuspended,
        canManualRefresh: users.canManualRefresh,
        canViewSystem: users.canViewSystem,
        createdAt: users.createdAt,
      });

    return NextResponse.json({
      user: {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("[api/admin/users/[userId]] PATCH failed:", error);
    return NextResponse.json(
      { error: "Úprava uživatele se nezdařila." },
      { status: 500 }
    );
  }
}
