import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  articles,
  storyClusters,
  triageFeedback,
  userArticleStates,
  userListItems,
  userLists,
  type UserArticleStateStatus,
} from "@/db/schema";
import type { SessionUser } from "@/lib/auth";
import type { StoryClusterDTO } from "@/types/news";

/**
 * Load a single published story cluster by ID.
 * When `user` is provided, also populates per-user read/seen status, saved list IDs,
 * and admin feedback flag. When `user` is null, returns public read-only defaults.
 */
export async function getStoryClusterById(
  clusterId: string,
  user: SessionUser | null = null
): Promise<StoryClusterDTO | null> {
  const [cluster] = await db
    .select({
      id: storyClusters.id,
      headlineCs: storyClusters.headlineCs,
      perexCs: storyClusters.perexCs,
      category: storyClusters.category,
      bestArticleId: storyClusters.bestArticleId,
      imageUrl: storyClusters.imageUrl,
      firstPublishedAt: storyClusters.firstPublishedAt,
      latestPublishedAt: storyClusters.latestPublishedAt,
      createdAt: storyClusters.createdAt,
      updatedAt: storyClusters.updatedAt,
    })
    .from(storyClusters)
    .where(eq(storyClusters.id, clusterId))
    .limit(1);

  if (!cluster) return null;

  const clusterArticles = await db
    .select({
      id: articles.id,
      clusterId: articles.clusterId,
      sourceId: articles.sourceId,
      sourceName: articles.sourceName,
      sourcePriority: articles.sourcePriority,
      originalTitle: articles.originalTitle,
      url: articles.url,
      language: articles.language,
      informationDensityScore: articles.informationDensityScore,
      imageUrl: articles.imageUrl,
      publishedAt: articles.publishedAt,
      fetchedAt: articles.fetchedAt,
    })
    .from(articles)
    .where(
      and(eq(articles.clusterId, cluster.id), eq(articles.status, "PUBLISHED"))
    )
    .orderBy(desc(articles.sourcePriority), desc(articles.publishedAt));

  if (clusterArticles.length === 0) {
    return null;
  }

  const sortedArticles = [...clusterArticles].sort((a, b) => {
    if (a.id === cluster.bestArticleId) return -1;
    if (b.id === cluster.bestArticleId) return 1;
    if (b.sourcePriority !== a.sourcePriority) {
      return b.sourcePriority - a.sourcePriority;
    }
    return b.publishedAt.getTime() - a.publishedAt.getTime();
  });

  let stateStatus: UserArticleStateStatus = "UNREAD";
  let readAt: string | null = null;
  let listIds: string[] = [];
  let hasFeedback: boolean | undefined;

  if (user) {
    const isAdmin = user.role === "ADMIN";
    const [stateRows, listRows, feedbackRows] = await Promise.all([
      db
        .select({
          status: userArticleStates.status,
          readAt: userArticleStates.readAt,
        })
        .from(userArticleStates)
        .where(
          and(
            eq(userArticleStates.userId, user.id),
            eq(userArticleStates.clusterId, cluster.id)
          )
        )
        .limit(1),
      db
        .select({ listId: userListItems.listId })
        .from(userListItems)
        .innerJoin(userLists, eq(userLists.id, userListItems.listId))
        .where(
          and(
            eq(userLists.userId, user.id),
            eq(userListItems.clusterId, cluster.id)
          )
        ),
      isAdmin
        ? db
            .select({ id: triageFeedback.id })
            .from(triageFeedback)
            .where(eq(triageFeedback.clusterId, cluster.id))
            .limit(1)
        : Promise.resolve([]),
    ]);

    if (stateRows[0]) {
      stateStatus = stateRows[0].status;
      readAt = stateRows[0].readAt ? stateRows[0].readAt.toISOString() : null;
    }
    listIds = listRows.map((r) => r.listId);
    if (isAdmin) {
      hasFeedback = feedbackRows.length > 0;
    }
  }

  return {
    id: cluster.id,
    headlineCs: cluster.headlineCs,
    perexCs: cluster.perexCs,
    category: cluster.category,
    bestArticleId: cluster.bestArticleId,
    imageUrl: cluster.imageUrl,
    firstPublishedAt: cluster.firstPublishedAt.toISOString(),
    latestPublishedAt: cluster.latestPublishedAt.toISOString(),
    createdAt: cluster.createdAt.toISOString(),
    updatedAt: cluster.updatedAt.toISOString(),
    stateStatus,
    isRead: stateStatus === "READ",
    readAt,
    articles: sortedArticles.map((art) => ({
      ...art,
      publishedAt: art.publishedAt.toISOString(),
      fetchedAt: art.fetchedAt.toISOString(),
    })),
    listIds,
    ...(hasFeedback !== undefined ? { hasFeedback } : {}),
  };
}
