import { redirect } from "next/navigation";
import { getFreshSessionUser } from "@/lib/auth";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { ForceSuspendedSignOut } from "@/components/ForceSuspendedSignOut";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const fresh = await getFreshSessionUser();
  if (fresh.status === "unauthenticated") {
    redirect("/login");
  }
  if (fresh.status === "suspended") {
    return <ForceSuspendedSignOut />;
  }
  if (fresh.user.role !== "ADMIN") {
    redirect("/");
  }

  return <AdminDashboard currentUser={fresh.user} />;
}
