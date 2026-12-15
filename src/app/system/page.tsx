import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { logUserActivity } from "@/lib/activity";
import { getFreshSessionUser } from "@/lib/auth";
import { ForceSuspendedSignOut } from "@/components/ForceSuspendedSignOut";
import { SystemDashboard } from "@/components/SystemDashboard";

export const dynamic = "force-dynamic";

export default async function SystemPage() {
  const [fresh, requestHeaders] = await Promise.all([
    getFreshSessionUser(),
    headers(),
  ]);
  if (fresh.status === "unauthenticated") {
    redirect("/login");
  }
  if (fresh.status === "suspended") {
    return <ForceSuspendedSignOut />;
  }
  if (fresh.user.role !== "ADMIN" && !fresh.user.canViewSystem) {
    redirect("/");
  }

  await logUserActivity({
    userId: fresh.user.id,
    eventType: "PAGE_VIEW",
    path: "/system",
    detail: "Systém & Zdroje",
    headers: requestHeaders,
  });

  return <SystemDashboard currentUser={fresh.user} />;
}
