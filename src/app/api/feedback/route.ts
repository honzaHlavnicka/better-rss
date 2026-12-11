import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  articles,
  storyClusters,
  triageFeedback,
  userArticleStates,
} from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";
import { restoreJunkArticle } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const feedbackSchema = z.object({
  verdict: z.enum(["FALSE_POSITIVE", "FALSE_NEGATIVE"]),
  clusterId: z.string().min(1).optional(),
  articleId: z.string().min(1).optional(),
  userNote: z.string().max(1000).optional(),
  restore: z.boolean().optional(),
});

export async function POST(request: Request) {
  const user = await requireSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = feedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Neplatný formát zpětné vazby." },
        { status: 400 }
      );
    }

    const { verdict, clusterId, articleId, userNote, restore } = parsed.data;
    const trimmedNote = userNote?.trim() || null;

    if (verdict === "FALSE_POSITIVE") {
      if (!clusterId) {
        return NextResponse.json(
          { error: "Chybí clusterId." },
          { status: 400 }
        );
      }

      const [cluster] = await db
        .select()
        .from(storyClusters)
        .where(eq(storyClusters.id, clusterId))
        .limit(1);

      if (!cluster) {
        return NextResponse.json(
          { error: "Událost nebyla nalezena." },
          { status: 404 }
        );
      }

      // Find best article or highest-priority article in cluster for eval log context
      const clusterArticles = await db
        .select()
        .from(articles)
        .where(eq(articles.clusterId, clusterId))
        .orderBy(desc(articles.sourcePriority));

      const refArticle =
        clusterArticles.find((a) => a.id === cluster.bestArticleId) ??
        clusterArticles[0] ??
        null;

      await db.insert(triageFeedback).values({
        userId: user.id,
        articleId: refArticle?.id ?? null,
        clusterId: cluster.id,
        verdict: "FALSE_POSITIVE",
        userNote: trimmedNote,
        sourceId: refArticle?.sourceId ?? "unknown",
        sourceName: refArticle?.sourceName ?? "Neznámý zdroj",
        originalTitle: refArticle?.originalTitle ?? cluster.headlineCs,
        rssSnippet: refArticle?.rssSnippet ?? cluster.perexCs,
        aiCategory: cluster.category,
        aiRejectionReason: null,
      });

      // Mark as READ for current user so it disappears immediately from their feed
      await db
        .insert(userArticleStates)
        .values({
          userId: user.id,
          clusterId: cluster.id,
          status: "READ",
          readAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [userArticleStates.userId, userArticleStates.clusterId],
          set: {
            status: "READ",
            readAt: new Date(),
          },
        });

      return NextResponse.json({ ok: true, verdict, clusterId: cluster.id });
    }

    // FALSE_NEGATIVE (from Hidden Junk folder)
    if (!articleId) {
      return NextResponse.json(
        { error: "Chybí articleId." },
        { status: 400 }
      );
    }

    const [article] = await db
      .select()
      .from(articles)
      .where(eq(articles.id, articleId))
      .limit(1);

    if (!article) {
      return NextResponse.json(
        { error: "Článek nebyl nalezen." },
        { status: 404 }
      );
    }

    await db.insert(triageFeedback).values({
      userId: user.id,
      articleId: article.id,
      clusterId: article.clusterId,
      verdict: "FALSE_NEGATIVE",
      userNote: trimmedNote,
      sourceId: article.sourceId,
      sourceName: article.sourceName,
      originalTitle: article.originalTitle,
      rssSnippet: article.rssSnippet ?? null,
      aiCategory: null,
      aiRejectionReason: article.rejectionReason ?? null,
    });

    let restoredClusterId: string | null = null;
    if (restore) {
      const restored = await restoreJunkArticle(article.id);
      restoredClusterId = restored.clusterId;
    }

    return NextResponse.json({
      ok: true,
      verdict,
      articleId: article.id,
      restored: Boolean(restore),
      restoredClusterId,
    });
  } catch (error) {
    console.error("[api/feedback] POST failed:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Nepodařilo se uložit zpětnou vazbu.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
