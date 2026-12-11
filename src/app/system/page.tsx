import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { SystemDashboard } from "@/components/SystemDashboard";

export const dynamic = "force-dynamic";

export default async function SystemPage() {
  const session = await auth();
  if (!session?.user?.email) {
    redirect("/login");
  }

  return <SystemDashboard userEmail={session.user.email} />;
}
