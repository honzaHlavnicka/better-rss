import { NextResponse } from "next/server";
import { and, desc, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  articles,
  pipelineRuns,
  sourceHealth,
  storyClusters,
  triageFeedback,
  userArticleStates,
  userListItems,
  userLists,
  type UserArticleStateStatus,
} from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import { cleanupStaleRunningRuns } from "@/lib/pipeline";
import { getManualRefreshQuota } from "@/lib/refresh-quota";
import { loadSourcesConfig } from "@/lib/sources";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authResult = await requireApiUser();
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;
  const isAdmin = user.role === "ADMIN";

  const { searchParams } = new URL(request.url);
  const view = searchParams.get("view") ?? "unread";
  const category = searchParams.get("category") ?? "";
  const listId = searchParams.get("listId") ?? "";
  const q = (searchParams.get("q") ?? "").trim();
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 50)));
  const offset = Math.max(0, Number(searchParams.get("offset") ?? 0));

  try {
    if (view === "list" && listId) {
      const [ownedList] = await db
        .select({ id: userLists.id })
        .from(userLists)
        .where(and(eq(userLists.id, listId), eq(userLists.userId, user.id)))
        .limit(1);

      if (!ownedList) {
        return NextResponse.json(
          { error: "Seznam nebyl nalezen." },
          { status: 404 }
        );
      }
    }

    const conditions = [];

    if (category && category !== "Vše") {
      conditions.push(eq(storyClusters.category, category));
    }

    if (q.length > 0) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(storyClusters.headlineCs, pattern),
          ilike(storyClusters.perexCs, pattern)
        )
      );
    }

    if (view === "unread") {
      // Main feed shows both UNREAD and SEEN (dimmed), hiding READ
      conditions.push(
        sql`COALESCE(${userArticleStates.status}, 'UNREAD') <> 'READ'`
      );
    } else if (view === "read") {
      conditions.push(eq(userArticleStates.status, "READ"));
    } else if (view === "list" && listId) {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM ${userListItems} uli
          WHERE uli.cluster_id = ${storyClusters.id}
            AND uli.list_id = ${listId}
        )`
      );
    }

    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM ${articles} a
        WHERE a.cluster_id = ${storyClusters.id}
          AND a.status = 'PUBLISHED'
      )`
    );

    const rawRows = await db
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
        stateStatus: sql<UserArticleStateStatus>`COALESCE(${userArticleStates.status}, 'UNREAD')`,
        readAt: userArticleStates.readAt,
      })
      .from(storyClusters)
      .leftJoin(
        userArticleStates,
        and(
          eq(userArticleStates.clusterId, storyClusters.id),
          eq(userArticleStates.userId, user.id)
        )
      )
      .where(and(...conditions))
      .orderBy(
        view === "read"
          ? desc(userArticleStates.readAt)
          : desc(storyClusters.latestPublishedAt)
      )
      .limit(limit + 1)
      .offset(offset);

    const hasMore = rawRows.length > limit;
    const rows = hasMore ? rawRows.slice(0, limit) : rawRows;
    const clusterIds = rows.map((r) => r.id);

    const clusterArticles =
      clusterIds.length > 0
        ? await db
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
              and(
                inArray(articles.clusterId, clusterIds),
                eq(articles.status, "PUBLISHED")
              )
            )
            .orderBy(desc(articles.sourcePriority), desc(articles.publishedAt))
        : [];

    const listMemberships =
      clusterIds.length > 0
        ? await db
            .select({
              clusterId: userListItems.clusterId,
              listId: userListItems.listId,
            })
            .from(userListItems)
            .innerJoin(userLists, eq(userLists.id, userListItems.listId))
            .where(
              and(
                eq(userLists.userId, user.id),
                inArray(userListItems.clusterId, clusterIds)
              )
            )
        : [];

    const feedbackClusterRows =
      isAdmin && clusterIds.length > 0
        ? await db
            .select({ clusterId: triageFeedback.clusterId })
            .from(triageFeedback)
            .where(inArray(triageFeedback.clusterId, clusterIds))
        : [];
    const feedbackClusterSet = new Set(
      feedbackClusterRows
        .map((r) => r.clusterId)
        .filter((id): id is string => Boolean(id))
    );

    const articlesByCluster = new Map<string, typeof clusterArticles>();
    for (const art of clusterArticles) {
      if (!art.clusterId) continue;
      const list = articlesByCluster.get(art.clusterId) ?? [];
      list.push(art);
      articlesByCluster.set(art.clusterId, list);
    }

    const listsByCluster = new Map<string, string[]>();
    for (const mem of listMemberships) {
      const list = listsByCluster.get(mem.clusterId) ?? [];
      list.push(mem.listId);
      listsByCluster.set(mem.clusterId, list);
    }

    const stories = rows.map((row) => {
      const arts = articlesByCluster.get(row.id) ?? [];
      const sortedArts = [...arts].sort((a, b) => {
        if (a.id === row.bestArticleId) return -1;
        if (b.id === row.bestArticleId) return 1;
        if (b.sourcePriority !== a.sourcePriority) {
          return b.sourcePriority - a.sourcePriority;
        }
        return b.publishedAt.getTime() - a.publishedAt.getTime();
      });

      return {
        id: row.id,
        headlineCs: row.headlineCs,
        perexCs: row.perexCs,
        category: row.category,
        bestArticleId: row.bestArticleId,
        imageUrl: row.imageUrl,
        firstPublishedAt: row.firstPublishedAt,
        latestPublishedAt: row.latestPublishedAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        stateStatus: row.stateStatus,
        isRead: row.stateStatus === "READ",
        readAt: row.readAt,
        articles: sortedArts,
        listIds: listsByCluster.get(row.id) ?? [],
        ...(isAdmin ? { hasFeedback: feedbackClusterSet.has(row.id) } : {}),
      };
    });

    await cleanupStaleRunningRuns();
    const [activeSources, refreshQuota] = await Promise.all([
      loadSourcesConfig(),
      getManualRefreshQuota(user),
    ]);
    const activeSourceIds = activeSources.map((s) => s.id);

    const [
      unreadCountRow,
      seenCountRow,
      readCountRow,
      junkCountRow,
      brokenSourcesRow,
      lastRunRow,
    ] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(storyClusters)
        .leftJoin(
          userArticleStates,
          and(
            eq(userArticleStates.clusterId, storyClusters.id),
            eq(userArticleStates.userId, user.id)
          )
        )
        .where(
          and(
            sql`COALESCE(${userArticleStates.status}, 'UNREAD') <> 'READ'`,
            sql`EXISTS (SELECT 1 FROM ${articles} a WHERE a.cluster_id = ${storyClusters.id} AND a.status = 'PUBLISHED')`
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(userArticleStates)
        .innerJoin(
          storyClusters,
          eq(storyClusters.id, userArticleStates.clusterId)
        )
        .where(
          and(
            eq(userArticleStates.userId, user.id),
            eq(userArticleStates.status, "SEEN")
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(userArticleStates)
        .innerJoin(
          storyClusters,
          eq(storyClusters.id, userArticleStates.clusterId)
        )
        .where(
          and(
            eq(userArticleStates.userId, user.id),
            eq(userArticleStates.status, "READ")
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(articles)
        .where(eq(articles.status, "HIDDEN_JUNK")),
      activeSourceIds.length > 0
        ? db
            .select({ count: sql<number>`count(*)::int` })
            .from(sourceHealth)
            .where(
              and(
                inArray(sourceHealth.sourceId, activeSourceIds),
                gte(sourceHealth.consecutiveFailures, 3)
              )
            )
        : Promise.resolve([{ count: 0 }]),
      db
        .select({
          id: pipelineRuns.id,
          startedAt: pipelineRuns.startedAt,
          finishedAt: pipelineRuns.finishedAt,
          status: pipelineRuns.status,
          stage: pipelineRuns.stage,
          progressText: pipelineRuns.progressText,
          publishedCount: pipelineRuns.publishedCount,
          junkCount: pipelineRuns.junkCount,
          promptTokens: pipelineRuns.promptTokens,
          cachedTokens: pipelineRuns.cachedTokens,
          completionTokens: pipelineRuns.completionTokens,
          embeddingTokens: pipelineRuns.embeddingTokens,
          estimatedCostUsd: pipelineRuns.estimatedCostUsd,
        })
        .from(pipelineRuns)
        .orderBy(desc(pipelineRuns.startedAt))
        .limit(1),
    ]);

    const canViewSystem = isAdmin || user.canViewSystem;

    return NextResponse.json({
      stories,
      hasMore,
      counts: {
        unread: unreadCountRow[0]?.count ?? 0,
        seen: seenCountRow[0]?.count ?? 0,
        read: readCountRow[0]?.count ?? 0,
        junk: junkCountRow[0]?.count ?? 0,
        brokenSources: canViewSystem ? brokenSourcesRow[0]?.count ?? 0 : 0,
      },
      lastRun: lastRunRow[0] ?? null,
      refreshQuota,
      currentUser: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        canManualRefresh: user.canManualRefresh,
        canViewSystem: user.canViewSystem,
      },
    });
  } catch (error) {
    console.error("[api/stories] GET failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se načíst zprávy." },
      { status: 500 }
    );
  }
}
