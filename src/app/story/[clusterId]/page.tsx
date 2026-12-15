import { cache } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ForceSuspendedSignOut } from "@/components/ForceSuspendedSignOut";
import { StoryDetailView } from "@/components/StoryDetailView";
import { logUserActivity } from "@/lib/activity";
import { getFreshSessionUser } from "@/lib/auth";
import { getStoryClusterById } from "@/lib/stories";
import {
  buildStoryMetadata,
  resolveRequestOrigin,
  SITE_NAME,
} from "@/lib/story-share";

export const dynamic = "force-dynamic";

interface StoryPageProps {
  params: Promise<{ clusterId: string }>;
}

const loadPublicStory = cache((clusterId: string) =>
  getStoryClusterById(clusterId, null)
);

export async function generateMetadata({
  params,
}: StoryPageProps): Promise<Metadata> {
  const [{ clusterId }, requestHeaders] = await Promise.all([params, headers()]);
  const story = await loadPublicStory(clusterId);

  if (!story) {
    return {
      title: `Událost nenalezena | ${SITE_NAME}`,
      robots: { index: false, follow: false },
    };
  }

  const origin = resolveRequestOrigin(requestHeaders);
  return buildStoryMetadata(story, origin);
}

export default async function StoryPage({ params }: StoryPageProps) {
  const [{ clusterId }, fresh, requestHeaders] = await Promise.all([
    params,
    getFreshSessionUser(),
    headers(),
  ]);

  if (fresh.status === "suspended") {
    return <ForceSuspendedSignOut />;
  }

  const user = fresh.status === "authenticated" ? fresh.user : null;
  const story = user
    ? await getStoryClusterById(clusterId, user)
    : await loadPublicStory(clusterId);

  if (!story) {
    notFound();
  }

  if (user) {
    await logUserActivity({
      userId: user.id,
      eventType: "PAGE_VIEW",
      path: `/story/${clusterId}`,
      detail: story.headlineCs,
      headers: requestHeaders,
    });
  }

  return <StoryDetailView initialStory={story} currentUser={user} />;
}
