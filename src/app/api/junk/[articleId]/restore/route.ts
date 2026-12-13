import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { restoreJunkArticle } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ articleId: string }> }
) {
  const authResult = await requireApiUser({ requireAdmin: true });
  if (authResult.errorResponse) return authResult.errorResponse;

  const { articleId } = await context.params;

  try {
    const result = await restoreJunkArticle(articleId);
    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Nepodařilo se obnovit článek do feedu.";
    console.error("[api/junk/restore] POST failed:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
