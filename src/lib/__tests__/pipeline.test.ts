import { describe, expect, it } from "vitest";
import {
  extractValidHttpsImageUrl,
  loadSourcesConfig,
  matchesJunkUrlFilter,
  normalizeArticleUrl,
  parseCzechCardDate,
  safePublishedDate,
  sanitizeRssXml,
  truncateInvertedPyramid,
} from "@/lib/sources";
import {
  blendAndNormalizeEmbeddings,
  canSkipB2ForCleanCzech,
  computeArticleRankScore,
  cosineSimilarity,
  extractFirstSentence,
  selectBestArticleId,
} from "@/lib/pipeline/scoring";
import {
  REWRITE_B2_SYSTEM_PROMPT,
  SYNTHESIZE_D_SYSTEM_PROMPT,
  TRIAGE_B1_SYSTEM_PROMPT,
  clusterJudgeBatchSchema,
  rewriteB2BatchSchema,
  synthesizeDSchema,
  triageB1BatchSchema,
} from "@/lib/ai/prompts";
import { STORY_CATEGORIES } from "@/lib/constants";

describe("sources, URL pre-filter, XML sanitize, images & inverted pyramid", () => {
  it("loads and validates unified 19-source config/sources.json", async () => {
    const sources = await loadSourcesConfig();
    expect(sources.length).toBe(19);
    expect(sources.some((s) => s.type === "rss")).toBe(true);
    expect(sources.some((s) => s.type === "scrape")).toBe(true);
    expect(sources.some((s) => s.id === "mc-praha-6")).toBe(true);
    expect(sources.some((s) => s.id === "mesec-cz")).toBe(true);
    expect(sources.some((s) => s.id === "idnes-praha" && s.url.includes("c=prahah"))).toBe(true);
  });

  it("parses Czech card dates including non-breaking spaces", () => {
    const now = new Date(2026, 11, 12, 16, 0, 0);
    const parsed = parseCzechCardDate("11.\u00a012.\u00a02026", now);
    expect(parsed).not.toBeNull();
    expect(parsed!.getFullYear()).toBe(2026);
    expect(parsed!.getMonth()).toBe(11);
    expect(parsed!.getDate()).toBe(11);
    expect(parsed!.getHours()).toBe(12);
    expect(parseCzechCardDate("no date here", now)).toBeNull();
  });

  it("sanitizes unescaped ampersands in malformed RSS XML (kurzy.cz)", () => {
    const raw =
      '<?xml version="1.0" encoding="windows-1250"?><rss><item><link>https://www.kurzy.cz/zpravy/?a=1&b=2&amp;c=3</link></item></rss>';
    const clean = sanitizeRssXml(raw);
    expect(clean).toContain('encoding="utf-8"');
    expect(clean).toContain("?a=1&amp;b=2&amp;c=3");
  });

  it("validates HTTPS image URLs and rejects HTTP/SVG/pixels", () => {
    expect(
      extractValidHttpsImageUrl("https://cdn.example.cz/photo.jpg")
    ).toBe("https://cdn.example.cz/photo.jpg");
    expect(extractValidHttpsImageUrl("http://insecure.cz/a.jpg")).toBeNull();
    expect(extractValidHttpsImageUrl("https://cdn.example.cz/logo.svg")).toBeNull();
    expect(extractValidHttpsImageUrl("https://cdn.example.cz/1x1.gif")).toBeNull();
  });

  it("clamps future publication timestamps to now", () => {
    const now = new Date("2026-12-11T20:00:00Z");
    const past = new Date("2026-12-11T18:00:00Z");
    const future = new Date("2026-12-12T05:00:00Z");

    expect(safePublishedDate(past, now).getTime()).toBe(past.getTime());
    expect(safePublishedDate(future, now).getTime()).toBe(now.getTime());
    expect(safePublishedDate("invalid-date", now).getTime()).toBe(now.getTime());
  });

  it("filters obvious junk URLs deterministically in Step 0", () => {
    expect(
      matchesJunkUrlFilter(
        "https://www.novinky.cz/clanek/vtipy-neco-40613506"
      )
    ).toBe(true);
    expect(
      matchesJunkUrlFilter(
        "https://www.theverge.com/gadgets/1054984/resident-evil-requiem-half-off-deal-sale-ps5"
      )
    ).toBe(true);
    expect(
      matchesJunkUrlFilter(
        "https://www.theverge.com/gadgets/1026041/holiday-gift-guide-2026"
      )
    ).toBe(true);
    expect(
      matchesJunkUrlFilter(
        "https://www.theguardian.com/music/2026/dec/11/gotye-sues-doechii"
      )
    ).toBe(true);
    expect(
      matchesJunkUrlFilter(
        "https://www.bbc.co.uk/news/videos/cqp86rd69d7ko"
      )
    ).toBe(true);
    expect(
      matchesJunkUrlFilter(
        "https://www.praha6.cz/cs/zpravodajstvi/omezeni-provozu-uradu_80882.html"
      )
    ).toBe(false);
    expect(
      matchesJunkUrlFilter(
        "https://www.irozhlas.cz/zpravy-domov/rozpocet-2027_261211"
      )
    ).toBe(false);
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

  it("allows deeper paragraphs up to 3,500 chars when clickbait_score >= 7", () => {
    const longParagraph = (idx: number) =>
      `Odstavec číslo ${idx}: ` + "obsah textu ".repeat(55);
    const body = Array.from({ length: 10 }, (_, i) => longParagraph(i + 1)).join(
      "\n\n"
    );

    const lowClickbait = truncateInvertedPyramid(body, 4);
    const highClickbait = truncateInvertedPyramid(body, 8);

    expect(lowClickbait.length).toBeLessThanOrEqual(2000);
    expect(highClickbait.length).toBeGreaterThan(2000);
    expect(highClickbait.length).toBeLessThanOrEqual(3500);
  });
});

describe("deterministic bestArticleId scoring & vector centroid", () => {
  it("computes exact formula sourcePriority*0.65 + density*0.35 + (cs ? 0.5 : 0)", () => {
    const csScore = computeArticleRankScore({
      id: "a",
      sourcePriority: 10,
      informationDensityScore: 8,
      language: "cs",
      publishedAt: null,
    });
    expect(csScore).toBeCloseTo(10 * 0.65 + 8 * 0.35 + 0.5, 5);

    const enScore = computeArticleRankScore({
      id: "b",
      sourcePriority: 10,
      informationDensityScore: 8,
      language: "en",
      publishedAt: null,
    });
    expect(enScore).toBeCloseTo(10 * 0.65 + 8 * 0.35, 5);

    const best = selectBestArticleId([
      {
        id: "low",
        sourcePriority: 4,
        informationDensityScore: 9,
        language: "cs",
        publishedAt: new Date("2026-12-11T10:00:00Z"),
      },
      {
        id: "ct24-strong",
        sourcePriority: 10,
        informationDensityScore: 8,
        language: "cs",
        publishedAt: new Date("2026-12-11T09:00:00Z"),
      },
      {
        id: "bbc-strong",
        sourcePriority: 10,
        informationDensityScore: 8,
        language: "en",
        publishedAt: new Date("2026-12-11T11:00:00Z"),
      },
    ]);
    expect(best).toBe("ct24-strong");
  });

  it("blends embeddings and produces unit-length L2 normalized vector", () => {
    const blended = blendAndNormalizeEmbeddings([1, 0, 0], [0, 1, 0], 1);
    const norm = Math.sqrt(blended.reduce((acc, v) => acc + v * v, 0));
    expect(norm).toBeCloseTo(1, 5);
    expect(blended[0]).toBeCloseTo(blended[1], 5);
  });
});

describe("AI batch & synthesis JSON schemas", () => {
  it("parses compact Step B1 batch triage payload", () => {
    const parsed = triageB1BatchSchema.parse({
      items: [
        {
          idx: 0,
          rel: true,
          rej: null,
          cat: "Praha 6 & Praha",
          cb: 2,
          fetch: false,
        },
        {
          idx: 1,
          rel: false,
          rej: "sport",
          cat: null,
          cb: null,
          fetch: false,
        },
      ],
    });
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0].cat).toBe("Praha 6 & Praha");
    expect(parsed.items[1].rej).toBe("sport");
  });

  it("extracts first Czech sentence and evaluates clean CZ B2 skip rules", () => {
    expect(
      extractFirstSentence(
        "Městská část Praha 6 od 15. prosince uzavře ulici Jugoslávských partyzánů kvůli opravě vodovodu. Omezení potrvá pět dní."
      )
    ).toBe(
      "Městská část Praha 6 od 15. prosince uzavře ulici Jugoslávských partyzánů kvůli opravě vodovodu."
    );

    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);

    expect(
      canSkipB2ForCleanCzech({
        language: "cs",
        clickbaitScore: 2,
        needsFetch: false,
        rssSnippet:
          "Česká národní banka ponechala základní úrokovou sazbu beze změny na 3,5 procenta kvůli přetrvávající inflaci ve službách.",
      })
    ).toBe(true);

    // Truncated snippet ending with ellipsis must NOT skip B2
    expect(
      canSkipB2ForCleanCzech({
        language: "cs",
        clickbaitScore: 2,
        needsFetch: false,
        rssSnippet:
          "Česká národní banka ponechala základní úrokovou sazbu beze změny na 3,5 procenta kvůli přetrvávající inflaci ve služb...",
      })
    ).toBe(false);

    // Foreign language must NOT skip B2
    expect(
      canSkipB2ForCleanCzech({
        language: "en",
        clickbaitScore: 1,
        needsFetch: false,
        rssSnippet:
          "The European Commission published final implementation rules for the Cyber Resilience Act affecting commercial software vendors.",
      })
    ).toBe(false);
  });

  it("parses Step B2 batch CZ rewrite (with cat correction), short-ID gray-zone judge, and Step D synthesis payloads", () => {
    const b2 = rewriteB2BatchSchema.parse({
      items: [
        {
          idx: 0,
          still_relevant: true,
          cat: "Praha 6 & Praha",
          headline_cs: "Praha 6 omezí provoz v Dejvicích",
          perex_cs:
            "Městská část Praha 6 od pondělí částečně uzavře část ulice Jugoslávských partyzánů v Dejvicích kvůli opravě vodovodu. Omezení potrvá pět dní a autobusy pojedou po objížďce.",
          density: 8,
        },
        {
          idx: 1,
          still_relevant: false,
          cat: null,
          headline_cs: "",
          perex_cs: "",
          density: 0, // out-of-range small-model glitch clamped safely to 1
        },
      ],
    });
    expect(b2.items[0].cat).toBe("Praha 6 & Praha");
    expect(b2.items[0].density).toBe(8);
    expect(b2.items[1].density).toBe(1);
    expect(b2.items[1].cat).toBeNull();

    // Triage B1 resilience against minor small-model glitches
    const b1Edge = triageB1BatchSchema.parse({
      items: [
        { idx: 0, rel: true, rej: "", cat: "Neexistujici", cb: 0, fetch: false },
      ],
    });
    expect(b1Edge.items[0].rej).toBeNull();
    expect(b1Edge.items[0].cat).toBeNull();
    expect(b1Edge.items[0].cb).toBe(1);

    const judge = clusterJudgeBatchSchema.parse({
      items: [
        { idx: 0, matchId: 1 },
        { idx: 1, matchId: "2" },
        { idx: 2, matchId: 0 },
        { idx: 3, matchId: null },
      ],
    });
    expect(judge.items[0].matchId).toBe(1);
    expect(judge.items[1].matchId).toBe(2);
    expect(judge.items[2].matchId).toBeNull();
    expect(judge.items[3].matchId).toBeNull();

    const d = synthesizeDSchema.parse({
      headline_cs: "Praha 6 uzavře část ulice v Dejvicích",
      perex_cs:
        "Městská část Praha 6 od 15. prosince uzavře úsek ulice Jugoslávských partyzánů v Dejvicích kvůli havarijní opravě vodovodu. Omezení potrvá pět dní a autobusové linky pojedou po objízdné trase.",
      category: "Praha 6 & Praha",
    });
    expect(d.headline_cs).toContain("Praha 6");

    // Verify STORY_CATEGORIES are dynamically interpolated into all prompts
    for (const cat of STORY_CATEGORIES) {
      expect(TRIAGE_B1_SYSTEM_PROMPT).toContain(`"${cat}"`);
      expect(REWRITE_B2_SYSTEM_PROMPT).toContain(`"${cat}"`);
      expect(SYNTHESIZE_D_SYSTEM_PROMPT).toContain(`"${cat}"`);
    }
  });
});
