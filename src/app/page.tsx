import { redirect } from "next/navigation";
import { getFreshSessionUser } from "@/lib/auth";
import { ForceSuspendedSignOut } from "@/components/ForceSuspendedSignOut";
import { NewsAggregatorApp } from "@/components/NewsAggregatorApp";
import type { FeedViewMode } from "@/types/news";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{ view?: string; listId?: string }>;
}

const VALID_VIEWS = new Set<FeedViewMode>(["unread", "read", "junk", "list"]);

export default async function HomePage({ searchParams }: HomePageProps) {
  const [fresh, params] = await Promise.all([
    getFreshSessionUser(),
    searchParams,
  ]);
  if (fresh.status === "unauthenticated") {
    redirect("/login");
  }
  if (fresh.status === "suspended") {
    return <ForceSuspendedSignOut />;
  }

  const initialView: FeedViewMode =
    params.view && VALID_VIEWS.has(params.view as FeedViewMode)
      ? (params.view as FeedViewMode)
      : "unread";
  const initialListId =
    initialView === "list" && params.listId ? params.listId : null;

  return (
    <NewsAggregatorApp
      initialUser={fresh.user}
      initialView={initialView}
      initialListId={initialListId}
    />
  );
}
