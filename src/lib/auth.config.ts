import type { NextAuthConfig } from "next-auth";

export const authConfig: NextAuthConfig = {
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = Boolean(auth?.user);
      const { pathname, searchParams } = nextUrl;

      // Public routes
      if (
        pathname === "/login" ||
        pathname === "/register" ||
        pathname === "/api/health" ||
        pathname.startsWith("/story/") ||
        pathname.startsWith("/api/auth") ||
        pathname.startsWith("/api/cron") ||
        pathname === "/manifest.json" ||
        pathname.startsWith("/icons/") ||
        pathname === "/sw.js" ||
        pathname.startsWith("/workbox-")
      ) {
        // Avoid redirect loop when a suspended user is redirected to /login?error=suspended
        if (
          (pathname === "/login" || pathname === "/register") &&
          isLoggedIn &&
          searchParams.get("error") !== "suspended"
        ) {
          return Response.redirect(new URL("/", nextUrl));
        }
        return true;
      }

      // API routes return 401 JSON (never 307 redirect) when unauthenticated
      if (pathname.startsWith("/api/")) {
        if (!isLoggedIn) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        return true;
      }

      // Pages redirect to /login
      return isLoggedIn;
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.email = user.email;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user && token.id) {
        session.user.id = String(token.id);
      }
      return session;
    },
  },
  providers: [],
};
