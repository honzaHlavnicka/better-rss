import { redirect } from "next/navigation";
import { getFreshSessionUser } from "@/lib/auth";
import { ForceSuspendedSignOut } from "@/components/ForceSuspendedSignOut";
import { SystemDashboard } from "@/components/SystemDashboard";

export const dynamic = "force-dynamic";

export default async function SystemPage() {
  const fresh = await getFreshSessionUser();
  if (fresh.status === "unauthenticated") {
    redirect("/login");
  }
  if (fresh.status === "suspended") {
    return <ForceSuspendedSignOut />;
  }
  if (fresh.user.role !== "ADMIN" && !fresh.user.canViewSystem) {
    redirect("/");
  }

  return <SystemDashboard currentUser={fresh.user} />;
}
