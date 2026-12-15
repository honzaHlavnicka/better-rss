import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { asc, count, eq, max } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userActivityLogs, userLists, users } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import {
  isResendConfigured,
  sendInvitationEmail,
} from "@/lib/email/resend";

export const dynamic = "force-dynamic";

const createUserSchema = z.object({
  email: z.string().email("Neplatný formát e-mailu."),
  name: z.string().trim().max(80, "Jméno je příliš dlouhé.").optional(),
  password: z
    .string()
    .min(8, "Heslo musí mít alespoň 8 znaků.")
    .max(128, "Heslo je příliš dlouhé."),
  canManualRefresh: z.boolean().optional().default(false),
  canViewSystem: z.boolean().optional().default(false),
  sendInviteEmail: z.boolean().optional().default(false),
});

export async function GET() {
  const authResult = await requireApiUser({ requireAdmin: true });
  if (authResult.errorResponse) return authResult.errorResponse;

  try {
    const [rows, activityStats] = await Promise.all([
      db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          isSuspended: users.isSuspended,
          canManualRefresh: users.canManualRefresh,
          canViewSystem: users.canViewSystem,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(asc(users.createdAt)),
      db
        .select({
          userId: userActivityLogs.userId,
          lastActivityAt: max(userActivityLogs.createdAt),
          activityCount: count(),
        })
        .from(userActivityLogs)
        .groupBy(userActivityLogs.userId),
    ]);

    const activityMap = new Map(
      activityStats.map((stat) => [
        stat.userId,
        {
          lastActivityAt: stat.lastActivityAt
            ? stat.lastActivityAt.toISOString()
            : null,
          activityCount: Number(stat.activityCount ?? 0),
        },
      ])
    );

    return NextResponse.json({
      users: rows.map((u) => {
        const stats = activityMap.get(u.id);
        return {
          ...u,
          createdAt: u.createdAt.toISOString(),
          lastActivityAt: stats?.lastActivityAt ?? null,
          activityCount: stats?.activityCount ?? 0,
        };
      }),
      emailConfigured: isResendConfigured(),
    });
  } catch (error) {
    console.error("[api/admin/users] GET failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se načíst seznam uživatelů." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const authResult = await requireApiUser({ requireAdmin: true });
  if (authResult.errorResponse) return authResult.errorResponse;

  try {
    const body = await request.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Neplatné údaje uživatele." },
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
        canManualRefresh: parsed.data.canManualRefresh,
        canViewSystem: parsed.data.canViewSystem,
      })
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

    await db.insert(userLists).values({
      userId: created.id,
      name: "Přečíst později",
    });

    let inviteEmail: {
      attempted: boolean;
      sent: boolean;
      error?: string;
    } = { attempted: false, sent: false };

    if (parsed.data.sendInviteEmail) {
      const origin = request.headers.get("origin") || undefined;
      const sendResult = await sendInvitationEmail({
        to: created.email,
        recipientName: created.name,
        password: parsed.data.password,
        inviterName: authResult.user.name,
        canManualRefresh: created.canManualRefresh,
        appUrl: process.env.NEXTAUTH_URL?.trim() || origin,
      });
      inviteEmail = {
        attempted: true,
        sent: sendResult.sent,
        error: sendResult.error,
      };
    }

    return NextResponse.json(
      {
        user: {
          ...created,
          createdAt: created.createdAt.toISOString(),
        },
        inviteEmail,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[api/admin/users] POST failed:", error);
    return NextResponse.json(
      { error: "Založení uživatele se nezdařilo." },
      { status: 500 }
    );
  }
}
