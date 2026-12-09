import { NextResponse } from "next/server";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { articles } from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 60)));

  try {
    const conditions = [eq(articles.status, "HIDDEN_JUNK")];

    if (q.length > 0) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(articles.originalTitle, pattern),
          ilike(articles.rejectionReason, pattern),
          ilike(articles.sourceName, pattern)
        )!
      );
    }

    const items = await db
      .select({
        id: articles.id,
        sourceId: articles.sourceId,
        sourceName: articles.sourceName,
        originalTitle: articles.originalTitle,
        url: articles.url,
        language: articles.language,
        rejectionReason: articles.rejectionReason,
        publishedAt: articles.publishedAt,
        fetchedAt: articles.fetchedAt,
      })
      .from(articles)
      .where(and(...conditions))
      .orderBy(desc(articles.fetchedAt))
      .limit(limit);

    return NextResponse.json({ items });
  } catch (error) {
    console.error("[api/junk] GET failed:", error);
    return NextResponse.json(
      { error: "Nepodařilo se načíst skrytou složku." },
      { status: 500 }
    );
  }
}
