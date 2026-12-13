"use client";

import { useEffect } from "react";
import { signOut } from "next-auth/react";

export function ForceSuspendedSignOut() {
  useEffect(() => {
    void signOut({ callbackUrl: "/login?error=suspended" });
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-4">
      <div className="w-full max-w-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
        <p className="font-editorial text-lg text-[var(--text-primary)]">
          Účet byl pozastaven
        </p>
        <p className="mt-2 text-xs text-[var(--text-secondary)]">
          Váš účet byl pozastaven administrátorem. Přesměrovávám na přihlášení…
        </p>
      </div>
    </div>
  );
}
