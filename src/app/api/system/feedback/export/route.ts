import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { triageFeedback } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const authResult = await requireApiUser({ requireAdmin: true });
  if (authResult.errorResponse) return authResult.errorResponse;

  try {
    const rows = await db
      .select()
      .from(triageFeedback)
      .orderBy(desc(triageFeedback.createdAt))
      .limit(300);

    const falsePositives = rows.filter((r) => r.verdict === "FALSE_POSITIVE");
    const falseNegatives = rows.filter((r) => r.verdict === "FALSE_NEGATIVE");
    const clustering = rows.filter((r) => r.verdict === "CLUSTERING");
    const rewriteQuality = rows.filter((r) => r.verdict === "REWRITE_QUALITY");
    const today = new Date().toISOString().slice(0, 10);

    const lines: string[] = [
      `# AI Pipeline Feedback Export (${today})`,
      "",
      `Celkem záznamů: **${rows.length}** (B1 Balast: ${falsePositives.length} · B1 Užitečné: ${falseNegatives.length} · Slučování C: ${clustering.length} · Textace/Rubrika B2/D: ${rewriteQuality.length})`,
      "",
      "Tento soubor slouží jako podklad pro ruční nebo agentní ladění promptů B1, B2, rozhodčího C a syntézy D.",
      "",
      "---",
      "",
      `## 1. Filtr B1 — Mělo jít do koše (FALSE_POSITIVE, ${falsePositives.length})`,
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
          lines.push(`- **Poznámka admina:** ${item.userNote}`);
        }
        if (item.rssSnippet) {
          lines.push(`- **Snippet:** ${item.rssSnippet.slice(0, 350)}`);
        }
        lines.push("");
      }
    }

    lines.push("---", "");
    lines.push(
      `## 2. Filtr B1 — Mělo projít do feedu (FALSE_NEGATIVE, ${falseNegatives.length})`,
      ""
    );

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
          lines.push(`- **Poznámka admina:** ${item.userNote}`);
        }
        if (item.rssSnippet) {
          lines.push(`- **Snippet:** ${item.rssSnippet.slice(0, 350)}`);
        }
        lines.push("");
      }
    }

    lines.push("---", "");
    lines.push(
      `## 3. Slučování témat C (CLUSTERING, ${clustering.length})`,
      ""
    );

    if (clustering.length === 0) {
      lines.push("_Žádné záznamy._", "");
    } else {
      for (const item of clustering) {
        lines.push(`### ${item.clusterHeadlineCs ?? item.originalTitle}`);
        lines.push(`- **Kategorie:** ${item.aiCategory ?? "—"}`);
        lines.push(`- **Datum:** ${item.createdAt.toISOString()}`);
        if (item.userNote) {
          lines.push(`- **Poznámka admina:** ${item.userNote}`);
        }
        if (item.clusterSourcesJson && item.clusterSourcesJson.length > 0) {
          lines.push(
            `- **Zdroje v clusteru (${item.clusterSourcesJson.length}):**`
          );
          for (const src of item.clusterSourcesJson) {
            lines.push(
              `  - [${src.sourceName}] ${src.originalTitle} (${src.url})`
            );
          }
        } else {
          lines.push(
            `- **Hlavní zdroj:** ${item.sourceName} — ${item.originalTitle}`
          );
        }
        lines.push("");
      }
    }

    lines.push("---", "");
    lines.push(
      `## 4. Textace & Rubrika B2/D (REWRITE_QUALITY, ${rewriteQuality.length})`,
      ""
    );

    if (rewriteQuality.length === 0) {
      lines.push("_Žádné záznamy._", "");
    } else {
      for (const item of rewriteQuality) {
        lines.push(`### ${item.clusterHeadlineCs ?? item.originalTitle}`);
        lines.push(`- **Aktuální kategorie:** ${item.aiCategory ?? "—"}`);
        lines.push(`- **Datum:** ${item.createdAt.toISOString()}`);
        if (item.userNote) {
          lines.push(`- **Poznámka admina:** ${item.userNote}`);
        }
        if (item.clusterPerexCs) {
          lines.push(`- **Aktuální perex:** ${item.clusterPerexCs}`);
        }
        if (item.clusterSourcesJson && item.clusterSourcesJson.length > 0) {
          lines.push(`- **Podkladové zdroje:**`);
          for (const src of item.clusterSourcesJson) {
            lines.push(`  - [${src.sourceName}] ${src.originalTitle}`);
          }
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
