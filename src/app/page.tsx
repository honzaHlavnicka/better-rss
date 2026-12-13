import { redirect } from "next/navigation";
import { getFreshSessionUser } from "@/lib/auth";
import { ForceSuspendedSignOut } from "@/components/ForceSuspendedSignOut";
import { NewsAggregatorApp } from "@/components/NewsAggregatorApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const fresh = await getFreshSessionUser();
  if (fresh.status === "unauthenticated") {
    redirect("/login");
  }
  if (fresh.status === "suspended") {
    return <ForceSuspendedSignOut />;
  }

  return <NewsAggregatorApp initialUser={fresh.user} />;
}
