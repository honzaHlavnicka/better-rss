import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { triageFeedback } from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await requireSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rows = await db
      .select()
      .from(triageFeedback)
      .orderBy(desc(triageFeedback.createdAt))
      .limit(200);

    const falsePositives = rows.filter((r) => r.verdict === "FALSE_POSITIVE");
    const falseNegatives = rows.filter((r) => r.verdict === "FALSE_NEGATIVE");
    const today = new Date().toISOString().slice(0, 10);

    const lines: string[] = [
      `# Triage Feedback Export (${today})`,
      "",
      `Celkem záznamů: **${rows.length}** (Mělo jít do koše: ${falsePositives.length}, Mělo projít: ${falseNegatives.length})`,
      "",
      "Tento soubor slouží jako podklad pro ruční nebo agentní zpřesnění system promptu Kroku B1/B2 a URL pre-filtru.",
      "",
      "---",
      "",
      `## FALSE_POSITIVE — Mělo jít do koše (${falsePositives.length})`,
      "",
    ];

    if (falsePositives.length === 0) {
      lines.push("_Žádné záznamy._", "");
    } else {
      for (const item of falsePositives) {
        lines.push(`### ${item.originalTitle}`);
        lines.push(`- **Zdroj:** ${item.sourceName} (\`${item.sourceId}\`)`);
        lines.push(`- **AI kategorie:** ${item.aiCategory ?? "—"}`);
        lines.push(`- **Datum:** ${item.createdAt.toISOString()}`);
        if (item.userNote) {
          lines.push(`- **Poznámka uživatele:** ${item.userNote}`);
        }
        if (item.rssSnippet) {
          lines.push(`- **Snippet:** ${item.rssSnippet.slice(0, 350)}`);
        }
        lines.push("");
      }
    }

    lines.push("---", "");
    lines.push(`## FALSE_NEGATIVE — Mělo projít do feedu (${falseNegatives.length})`, "");

    if (falseNegatives.length === 0) {
      lines.push("_Žádné záznamy._", "");
    } else {
      for (const item of falseNegatives) {
        lines.push(`### ${item.originalTitle}`);
        lines.push(`- **Zdroj:** ${item.sourceName} (\`${item.sourceId}\`)`);
        lines.push(
          `- **AI důvod vyřazení:** \`${item.aiRejectionReason ?? "—"}\``
        );
        lines.push(`- **Datum:** ${item.createdAt.toISOString()}`);
        if (item.userNote) {
          lines.push(`- **Poznámka uživatele:** ${item.userNote}`);
        }
        if (item.rssSnippet) {
          lines.push(`- **Snippet:** ${item.rssSnippet.slice(0, 350)}`);
        }
        lines.push("");
      }
    }

    const markdown = lines.join("\n");
    return new NextResponse(markdown, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="triage-feedback-${today}.md"`,
      },
    });
  } catch (error) {
    console.error("[api/system/feedback/export] GET failed:", error);
    return NextResponse.json(
      { error: "Export zpětné vazby se nezdařil." },
      { status: 500 }
    );
  }
}
