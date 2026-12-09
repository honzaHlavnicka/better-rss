import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { NewsAggregatorApp } from "@/components/NewsAggregatorApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await auth();
  if (!session?.user?.email) {
    redirect("/login");
  }

  return <NewsAggregatorApp userEmail={session.user.email} />;
}
