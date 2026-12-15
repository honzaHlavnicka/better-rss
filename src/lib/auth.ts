import { headers } from "next/headers";
import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users, type UserRole } from "@/db/schema";
import { logUserActivity } from "./activity";
import { authConfig } from "./auth.config";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export class AccountSuspendedError extends CredentialsSignin {
  code = "ACCOUNT_SUSPENDED";
}

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  isSuspended: boolean;
  canManualRefresh: boolean;
  canViewSystem: boolean;
}

export type FreshSessionResult =
  | { status: "unauthenticated" }
  | { status: "suspended"; email: string }
  | { status: "authenticated"; user: SessionUser };

export const SUSPENDED_ERROR_MESSAGE =
  "Váš účet byl pozastaven administrátorem.";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "E-mail a heslo",
      credentials: {
        email: { label: "E-mail", type: "email" },
        password: { label: "Heslo", type: "password" },
      },
      async authorize(credentials) {
        const parsed = credentialsSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const email = parsed.data.email.trim().toLowerCase();
        const [user] = await db
          .select()
          .from(users)
          .where(eq(users.email, email))
          .limit(1);

        if (!user) return null;

        const valid = await bcrypt.compare(
          parsed.data.password,
          user.passwordHash
        );
        if (!valid) return null;

        if (user.isSuspended) {
          throw new AccountSuspendedError();
        }

        const reqHeaders = await headers().catch(() => null);
        await logUserActivity({
          userId: user.id,
          eventType: "LOGIN",
          path: "/login",
          detail: "Přihlášení e-mailem a heslem",
          headers: reqHeaders,
        });

        return {
          id: user.id,
          email: user.email,
        };
      },
    }),
  ],
});

/**
 * Always verify current role, permissions, and suspension status directly against PostgreSQL
 * instead of trusting static JWT claims.
 */
export async function getFreshSessionUser(): Promise<FreshSessionResult> {
  const session = await auth();
  if (!session?.user?.id || !session.user.email) {
    return { status: "unauthenticated" };
  }

  const [dbUser] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      isSuspended: users.isSuspended,
      canManualRefresh: users.canManualRefresh,
      canViewSystem: users.canViewSystem,
    })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!dbUser) {
    return { status: "unauthenticated" };
  }

  if (dbUser.isSuspended) {
    return { status: "suspended", email: dbUser.email };
  }

  return {
    status: "authenticated",
    user: dbUser,
  };
}

export async function requireApiUser(options?: {
  requireAdmin?: boolean;
  requireSystem?: boolean;
  requireManualRefresh?: boolean;
}): Promise<
  | { user: SessionUser; errorResponse?: never }
  | { user?: never; errorResponse: NextResponse }
> {
  const fresh = await getFreshSessionUser();

  if (fresh.status === "unauthenticated") {
    return {
      errorResponse: NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      ),
    };
  }

  if (fresh.status === "suspended") {
    return {
      errorResponse: NextResponse.json(
        {
          error: SUSPENDED_ERROR_MESSAGE,
          code: "ACCOUNT_SUSPENDED",
        },
        { status: 403 }
      ),
    };
  }

  const { user } = fresh;
  const isAdmin = user.role === "ADMIN";

  if (options?.requireAdmin && !isAdmin) {
    return {
      errorResponse: NextResponse.json(
        { error: "Přístup pouze pro administrátora." },
        { status: 403 }
      ),
    };
  }

  if (options?.requireSystem && !isAdmin && !user.canViewSystem) {
    return {
      errorResponse: NextResponse.json(
        { error: "Nemáte oprávnění k zobrazení diagnostiky systému." },
        { status: 403 }
      ),
    };
  }

  if (options?.requireManualRefresh && !isAdmin && !user.canManualRefresh) {
    return {
      errorResponse: NextResponse.json(
        { error: "Nemáte oprávnění k ruční aktualizaci zpráv." },
        { status: 403 }
      ),
    };
  }

  return { user };
}

export async function requireSessionUser(): Promise<SessionUser | null> {
  const fresh = await getFreshSessionUser();
  return fresh.status === "authenticated" ? fresh.user : null;
}
