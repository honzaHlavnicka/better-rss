import { describe, expect, it } from "vitest";
import {
  loadSourcesConfig,
  normalizeArticleUrl,
  truncateInvertedPyramid,
} from "@/lib/sources";
import {
  blendAndNormalizeEmbeddings,
  computeArticleRankScore,
  selectBestArticleId,
} from "@/lib/pipeline/scoring";
import {
  factExtractionB2Schema,
  rewriteDSchema,
  triageB1Schema,
} from "@/lib/ai/prompts";

describe("sources & inverted pyramid", () => {
  it("loads and validates config/sources.json", async () => {
    const sources = await loadSourcesConfig();
    expect(sources.length).toBeGreaterThanOrEqual(8);
    expect(sources.some((s) => s.type === "rss")).toBe(true);
    expect(sources.some((s) => s.type === "scrape")).toBe(true);
    expect(sources.some((s) => s.id === "mc-praha-6")).toBe(true);
  });

  it("normalizes URLs by stripping tracking params and resolving relative links", () => {
    expect(
      normalizeArticleUrl(
        "/aktuality/uzavirka-dejvice/?utm_source=rss&fbclid=123#top",
        "https://www.praha6.cz/aktuality"
      )
    ).toBe("https://www.praha6.cz/aktuality/uzavirka-dejvice");

    expect(normalizeArticleUrl("javascript:void(0)")).toBeNull();
  });

  it("truncates normal articles to first 3 paragraphs and max 2,000 chars", () => {
    const paragraphs = [
      "První odstavec přináší nejdůležitější informaci o schváleném rozpočtu pro rok 2027.",
      "Druhý odstavec doplňuje přesná čísla a dopady na domácnosti a firmy v celé České republice.",
      "Třetí odstavec vysvětluje pozici ministerstva financí i reakci opozice v Poslanecké sněmovně.",
      "Čtvrtý odstavec už by neměl být zahrnut při nízkém clickbait skóre.",
      "Pátý odstavec rovněž mimo limit.",
    ];
    const result = truncateInvertedPyramid(paragraphs.join("\n\n"), 3);
    expect(result).toContain("První odstavec");
    expect(result).toContain("Třetí odstavec");
    expect(result).not.toContain("Čtvrtý odstavec");
    expect(result.length).toBeLessThanOrEqual(2000);
  });

  it("allows deeper paragraphs up to 4,000 chars when clickbait_score >= 7", () => {
    const longParagraph = (idx: number) =>
      `Odstavec číslo ${idx}: ` + "obsah textu ".repeat(55);
    const body = Array.from({ length: 10 }, (_, i) => longParagraph(i + 1)).join(
      "\n\n"
    );

    const lowClickbait = truncateInvertedPyramid(body, 4);
    const highClickbait = truncateInvertedPyramid(body, 8);

    expect(lowClickbait.length).toBeLessThanOrEqual(2000);
    expect(highClickbait.length).toBeGreaterThan(2000);
    expect(highClickbait.length).toBeLessThanOrEqual(4000);
  });
});

describe("best article selection & vector centroid", () => {
  it("ranks articles combining sourcePriority and informationDensityScore", () => {
    const best = selectBestArticleId([
      {
        id: "tabloid-dense",
        sourcePriority: 3,
        informationDensityScore: 8,
        language: "cs",
        publishedAt: new Date("2026-12-09T10:00:00Z"),
      },
      {
        id: "ct24-strong",
        sourcePriority: 10,
        informationDensityScore: 9,
        language: "cs",
        publishedAt: new Date("2026-12-09T09:00:00Z"),
      },
      {
        id: "foreign-strong",
        sourcePriority: 10,
        informationDensityScore: 9,
        language: "en",
        publishedAt: new Date("2026-12-09T11:00:00Z"),
      },
    ]);

    expect(best).toBe("ct24-strong");
    expect(
      computeArticleRankScore({
        id: "a",
        sourcePriority: 10,
        informationDensityScore: 8,
        language: "cs",
        publishedAt: null,
      })
    ).toBeGreaterThan(
      computeArticleRankScore({
        id: "b",
        sourcePriority: 5,
        informationDensityScore: 8,
        language: "cs",
        publishedAt: null,
      })
    );
  });

  it("blends embeddings and produces unit-length L2 normalized vector", () => {
    const blended = blendAndNormalizeEmbeddings([1, 0, 0], [0, 1, 0], 1);
    const norm = Math.sqrt(blended.reduce((acc, v) => acc + v * v, 0));
    expect(norm).toBeCloseTo(1, 5);
    expect(blended[0]).toBeCloseTo(blended[1], 5);
  });
});

describe("AI structured JSON schemas", () => {
  it("parses Stage B1 triage payload", () => {
    const parsed = triageB1Schema.parse({
      is_relevant: true,
      rejection_reason: "",
      needs_full_text: false,
      clickbait_score: 2,
      category: "Praha 6 & Praha",
    });
    expect(parsed.is_relevant).toBe(true);
    expect(parsed.category).toBe("Praha 6 & Praha");
  });

  it("parses Stage B2 fact extraction and Stage D rewrite payloads", () => {
    const b2 = factExtractionB2Schema.parse({
      is_actually_junk: false,
      extracted_facts: "Praha 6 uzavře ulici Jugoslávských partyzánů od 15. prosince.",
      information_density_score: 8,
      category: "Praha 6 & Praha",
    });
    expect(b2.information_density_score).toBe(8);

    const d = rewriteDSchema.parse({
      headline_cs: "Praha 6 od 15. prosince uzavře část ulice Jugoslávských partyzánů",
      perex_cs:
        "Městská část Praha 6 od 15. prosince uzavře úsek ulice Jugoslávských partyzánů v Dejvicích kvůli havarijní opravě vodovodu. Omezení potrvá pět dní a autobusové linky pojedou po objízdné trase.",
      category: "Praha 6 & Praha",
    });
    expect(d.headline_cs).toContain("Praha 6");
  });
});
