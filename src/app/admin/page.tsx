import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { logUserActivity } from "@/lib/activity";
import { getFreshSessionUser } from "@/lib/auth";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { ForceSuspendedSignOut } from "@/components/ForceSuspendedSignOut";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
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
  if (fresh.user.role !== "ADMIN") {
    redirect("/");
  }

  await logUserActivity({
    userId: fresh.user.id,
    eventType: "PAGE_VIEW",
    path: "/admin",
    detail: "Administrace",
    headers: requestHeaders,
  });

  return <AdminDashboard currentUser={fresh.user} />;
}
