import { NextResponse } from "next/server";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  articles,
  pipelineRuns,
  storyClusters,
  userArticleStates,
  userListItems,
  userLists,
} from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const view = searchParams.get("view") ?? "unread";
  const category = searchParams.get("category") ?? "";
  const listId = searchParams.get("listId") ?? "";
  const q = (searchParams.get("q") ?? "").trim();
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 50)));
  const offset = Math.max(0, Number(searchParams.get("offset") ?? 0));

  try {
    // Verify list ownership if filtering by list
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
      conditions.push(
        sql`COALESCE(${userArticleStates.isRead}, false) = false`
      );
    } else if (view === "read") {
      conditions.push(eq(userArticleStates.isRead, true));
    } else if (view === "list" && listId) {
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM ${userListItems} uli
          WHERE uli.cluster_id = ${storyClusters.id}
            AND uli.list_id = ${listId}
        )`
      );
    }

    // Ensure cluster has at least one PUBLISHED article
    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM ${articles} a
        WHERE a.cluster_id = ${storyClusters.id}
          AND a.status = 'PUBLISHED'
      )`
    );

    const rows = await db
      .select({
        id: storyClusters.id,
        headlineCs: storyClusters.headlineCs,
        perexCs: storyClusters.perexCs,
        category: storyClusters.category,
        bestArticleId: storyClusters.bestArticleId,
        createdAt: storyClusters.createdAt,
        updatedAt: storyClusters.updatedAt,
        isRead: sql<boolean>`COALESCE(${userArticleStates.isRead}, false)`,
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
          : desc(storyClusters.updatedAt)
      )
      .limit(limit)
      .offset(offset);

    const clusterIds = rows.map((r) => r.id);

    // Fetch articles for returned clusters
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
            .orderBy(desc(articles.sourcePriority), desc(articles.fetchedAt))
        : [];

    // Fetch user's list memberships for returned clusters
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
      // Put bestArticle first in source list for editorial clarity
      const sortedArts = [...arts].sort((a, b) => {
        if (a.id === row.bestArticleId) return -1;
        if (b.id === row.bestArticleId) return 1;
        return b.sourcePriority - a.sourcePriority;
      });

      return {
        ...row,
        articles: sortedArts,
        listIds: listsByCluster.get(row.id) ?? [],
      };
    });

    // Global counts for sidebar badges + last pipeline run info
    const [unreadCountRow, readCountRow, junkCountRow, lastRunRow] =
      await Promise.all([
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
              sql`COALESCE(${userArticleStates.isRead}, false) = false`,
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
              eq(userArticleStates.isRead, true)
            )
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(articles)
          .where(eq(articles.status, "HIDDEN_JUNK")),
        db
          .select({
            id: pipelineRuns.id,
            startedAt: pipelineRuns.startedAt,
            finishedAt: pipelineRuns.finishedAt,
            status: pipelineRuns.status,
            publishedCount: pipelineRuns.publishedCount,
            junkCount: pipelineRuns.junkCount,
            promptTokens: pipelineRuns.promptTokens,
            completionTokens: pipelineRuns.completionTokens,
            embeddingTokens: pipelineRuns.embeddingTokens,
          })
          .from(pipelineRuns)
          .orderBy(desc(pipelineRuns.startedAt))
          .limit(1),
      ]);

    return NextResponse.json({
      stories,
      counts: {
        unread: unreadCountRow[0]?.count ?? 0,
        read: readCountRow[0]?.count ?? 0,
        junk: junkCountRow[0]?.count ?? 0,
      },
      lastRun: lastRunRow[0] ?? null,
    });
  } catch (error) {
    console.error("[api/stories] GET failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se načíst zprávy." },
      { status: 500 }
    );
  }
}
