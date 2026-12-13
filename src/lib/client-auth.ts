"use client";

import { signOut } from "next-auth/react";

let signingOutSuspended = false;

/**
 * Inspect any fetch Response; if backend returned 403 ACCOUNT_SUSPENDED,
 * immediately sign the user out and redirect to /login?error=suspended.
 */
export async function handleSuspendedResponse(res: Response): Promise<boolean> {
  if (res.status !== 403) return false;
  try {
    const cloned = res.clone();
    const data = await cloned.json();
    if (data?.code === "ACCOUNT_SUSPENDED") {
      if (!signingOutSuspended) {
        signingOutSuspended = true;
        await signOut({ callbackUrl: "/login?error=suspended" });
      }
      return true;
    }
  } catch {
    // Not JSON or already handled
  }
  return false;
}
