import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  articles,
  storyClusters,
  triageFeedback,
  type FeedbackClusterSourceSnapshot,
} from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import { restoreJunkArticle } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const feedbackSchema = z.object({
  verdict: z.enum([
    "FALSE_POSITIVE",
    "FALSE_NEGATIVE",
    "CLUSTERING",
    "REWRITE_QUALITY",
  ]),
  clusterId: z.string().min(1).optional(),
  articleId: z.string().min(1).optional(),
  userNote: z.string().max(1000).optional(),
  restore: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  const authResult = await requireApiUser({ requireAdmin: true });
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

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

    if (
      verdict === "FALSE_POSITIVE" ||
      verdict === "CLUSTERING" ||
      verdict === "REWRITE_QUALITY"
    ) {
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

      const clusterArticles = await db
        .select()
        .from(articles)
        .where(
          and(
            eq(articles.clusterId, clusterId),
            eq(articles.status, "PUBLISHED")
          )
        )
        .orderBy(desc(articles.sourcePriority), desc(articles.publishedAt));

      const refArticle =
        clusterArticles.find((a) => a.id === cluster.bestArticleId) ??
        clusterArticles[0] ??
        null;

      const clusterSources: FeedbackClusterSourceSnapshot[] =
        clusterArticles.map((a) => ({
          sourceId: a.sourceId,
          sourceName: a.sourceName,
          originalTitle: a.originalTitle,
          url: a.url,
        }));

      const includeClusterContext =
        verdict === "CLUSTERING" || verdict === "REWRITE_QUALITY";

      const [inserted] = await db
        .insert(triageFeedback)
        .values({
          userId: user.id,
          articleId: refArticle?.id ?? null,
          clusterId: cluster.id,
          verdict,
          userNote: trimmedNote,
          sourceId: refArticle?.sourceId ?? "unknown",
          sourceName: refArticle?.sourceName ?? "Neznámý zdroj",
          originalTitle: refArticle?.originalTitle ?? cluster.headlineCs,
          rssSnippet: refArticle?.rssSnippet ?? cluster.perexCs,
          aiCategory: cluster.category,
          aiRejectionReason: null,
          clusterHeadlineCs: includeClusterContext ? cluster.headlineCs : null,
          clusterPerexCs: includeClusterContext ? cluster.perexCs : null,
          clusterSourcesJson: includeClusterContext ? clusterSources : null,
        })
        .returning({ id: triageFeedback.id });

      // IMPORTANT: Submitting feedback NEVER dismisses, hides, or marks the cluster as READ.
      return NextResponse.json({
        ok: true,
        id: inserted.id,
        verdict,
        clusterId: cluster.id,
      });
    }

    // FALSE_NEGATIVE (from Hidden Junk folder, ADMIN only)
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

    const [inserted] = await db
      .insert(triageFeedback)
      .values({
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
        clusterHeadlineCs: null,
        clusterPerexCs: null,
        clusterSourcesJson: null,
      })
      .returning({ id: triageFeedback.id });

    let restoredClusterId: string | null = null;
    if (restore) {
      const restored = await restoreJunkArticle(article.id);
      restoredClusterId = restored.clusterId;
    }

    return NextResponse.json({
      ok: true,
      id: inserted.id,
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
