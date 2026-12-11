import fs from "node:fs/promises";
import path from "node:path";
import Parser from "rss-parser";
import * as cheerio from "cheerio";
import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";
import { z } from "zod";

export const sourceSelectorsSchema = z.object({
  listItem: z.string().min(1),
  title: z.string().min(1),
  link: z.string().min(1),
  snippet: z.string().optional(),
  content: z.string().optional(),
});

export const sourceConfigSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["rss", "scrape"]),
  url: z.string().url(),
  language: z.string().min(2).max(10).default("cs"),
  priority: z.number().int().min(1).max(10),
  selectors: sourceSelectorsSchema.optional(),
});

export const sourcesFileSchema = z.array(sourceConfigSchema);

export type SourceConfig = z.infer<typeof sourceConfigSchema>;

export interface RawFeedItem {
  sourceId: string;
  sourceName: string;
  sourcePriority: number;
  language: string;
  originalTitle: string;
  url: string;
  rssSnippet: string;
  publishedAt: Date | null;
  contentSelector?: string;
}

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const FEED_TIMEOUT_MS = 12_000;
const ARTICLE_SCRAPE_TIMEOUT_MS = 8_000;

/**
 * Krok 0: Deterministický URL pre-filtr pro zjevný balast (0 LLM tokenů).
 */
const JUNK_URL_PATTERNS: RegExp[] = [
  /\/vtipy(?:[/?#-]|$)/i,
  /\/horoskop(?:y)?(?:[/?#-]|$)/i,
  /\/bulvar(?:[/?#-]|$)/i,
  /\/celebrity(?:[/?#-]|$)/i,
  /-deal-sale(?:[/?#-]|$)/i,
  /gift-guide(?:[/?#-]|$)/i,
  /\/music\//i,
  /\/videos?\//i,
  /\/podcast(?:y|s)?(?:[/?#-]|$)/i,
  /\/recepty?(?:[/?#-]|$)/i,
  /\/kviz(?:y)?(?:[/?#-]|$)/i,
  /\/soutez(?:e)?(?:[/?#-]|$)/i,
  /\/showbiz(?:[/?#-]|$)/i,
  /\/astrologie(?:[/?#-]|$)/i,
  /\/revue\//i,
];

export function matchesJunkUrlFilter(url: string): boolean {
  return JUNK_URL_PATTERNS.some((pattern) => pattern.test(url));
}

export async function loadSourcesConfig(): Promise<SourceConfig[]> {
  const configPath = path.resolve(
    process.cwd(),
    process.env.SOURCES_CONFIG_PATH ?? "config/sources.json"
  );
  const raw = await fs.readFile(configPath, "utf-8");
  const json: unknown = JSON.parse(raw);
  return sourcesFileSchema.parse(json);
}

/**
 * Normalize article URLs to avoid duplicates caused by UTM/tracking parameters or hash fragments.
 */
export function normalizeArticleUrl(rawUrl: string, baseUrl?: string): string | null {
  try {
    const parsed = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    const trackingParams = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "fbclid",
      "gclid",
      "mc_cid",
      "mc_eid",
    ];
    for (const param of trackingParams) {
      parsed.searchParams.delete(param);
    }
    parsed.hash = "";

    // Trim trailing slash except for root path
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function cleanText(input: string | undefined | null): string {
  if (!input) return "";
  return input
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchWithTimeout(
  url: string,
  accept: string,
  timeoutMs = FEED_TIMEOUT_MS
): Promise<string> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "User-Agent": USER_AGENT,
      Accept: accept,
      "Accept-Language": "cs-CZ,cs;q=0.9,en;q=0.8",
    },
    redirect: "follow",
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }
  return await response.text();
}

export async function fetchSourceItems(
  source: SourceConfig
): Promise<RawFeedItem[]> {
  if (source.type === "rss") {
    return fetchRssSource(source);
  }
  return fetchScrapeSource(source);
}

async function fetchRssSource(source: SourceConfig): Promise<RawFeedItem[]> {
  const xml = await fetchWithTimeout(
    source.url,
    "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8"
  );
  const parser = new Parser({
    timeout: FEED_TIMEOUT_MS,
    customFields: {
      item: ["description", "summary", "content:encoded"],
    },
  });
  const feed = await parser.parseString(xml);
  const items: RawFeedItem[] = [];
  const seenInFeed = new Set<string>();

  for (const entry of feed.items ?? []) {
    const rawLink = entry.link ?? entry.guid;
    if (!rawLink) continue;
    const normalizedUrl = normalizeArticleUrl(rawLink, source.url);
    if (!normalizedUrl || seenInFeed.has(normalizedUrl)) continue;
    seenInFeed.add(normalizedUrl);

    const title = cleanText(entry.title);
    if (!title) continue;

    const snippetSource =
      entry.contentSnippet ||
      entry.summary ||
      (entry as { description?: string }).description ||
      entry.content ||
      "";
    const rssSnippet = cleanText(snippetSource).slice(0, 600);

    let publishedAt: Date | null = null;
    const dateStr = entry.isoDate ?? entry.pubDate;
    if (dateStr) {
      const parsedDate = new Date(dateStr);
      if (!Number.isNaN(parsedDate.getTime())) {
        publishedAt = parsedDate;
      }
    }

    items.push({
      sourceId: source.id,
      sourceName: source.name,
      sourcePriority: source.priority,
      language: source.language,
      originalTitle: title,
      url: normalizedUrl,
      rssSnippet,
      publishedAt,
    });
  }

  return items;
}

async function fetchScrapeSource(source: SourceConfig): Promise<RawFeedItem[]> {
  if (!source.selectors) {
    throw new Error(`Scrape source "${source.id}" is missing selectors config`);
  }

  const html = await fetchWithTimeout(
    source.url,
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
  );
  const $ = cheerio.load(html);
  const items: RawFeedItem[] = [];
  const seenInPage = new Set<string>();

  $(source.selectors.listItem).each((_idx, el) => {
    const node = $(el);
    const linkEl = node.find(source.selectors!.link).first();
    const rawHref = linkEl.attr("href") ?? node.attr("href");
    if (!rawHref) return;

    const normalizedUrl = normalizeArticleUrl(rawHref, source.url);
    if (!normalizedUrl || seenInPage.has(normalizedUrl)) return;

    const titleText = cleanText(
      node.find(source.selectors!.title).first().text() || linkEl.text()
    );
    if (!titleText || titleText.length < 8) return;

    seenInPage.add(normalizedUrl);

    const snippetText = source.selectors!.snippet
      ? cleanText(node.find(source.selectors!.snippet).first().text()).slice(
          0,
          600
        )
      : "";

    items.push({
      sourceId: source.id,
      sourceName: source.name,
      sourcePriority: source.priority,
      language: source.language,
      originalTitle: titleText,
      url: normalizedUrl,
      rssSnippet: snippetText,
      publishedAt: new Date(),
      contentSelector: source.selectors!.content,
    });
  });

  // Cap scraped listing per run to top 25 newest entries
  return items.slice(0, 25);
}

/**
 * Inverted-pyramid truncation:
 * - Default (clickbait_score < 7): first 3 paragraphs, max 2,000 chars.
 * - High clickbait (clickbait_score >= 7): allow deeper paragraphs up to 3,500 chars
 *   because clickbait articles bury the real news lower down.
 */
export function truncateInvertedPyramid(
  rawText: string,
  clickbaitScore: number
): string {
  const highClickbait = clickbaitScore >= 7;
  const maxChars = highClickbait ? 3500 : 2000;
  const maxParagraphs = highClickbait ? 8 : 3;

  const paragraphs = rawText
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length >= 25);

  if (paragraphs.length === 0) {
    return rawText.replace(/\s+/g, " ").trim().slice(0, maxChars);
  }

  const selected: string[] = [];
  let totalLength = 0;

  for (const para of paragraphs) {
    if (selected.length >= maxParagraphs) break;
    const separatorLen = selected.length > 0 ? 2 : 0;
    if (totalLength + separatorLen + para.length > maxChars) {
      const remaining = maxChars - totalLength - separatorLen;
      if (remaining > 120) {
        selected.push(para.slice(0, remaining).trim());
      }
      break;
    }
    selected.push(para);
    totalLength += separatorLen + para.length;
  }

  return selected.join("\n\n").slice(0, maxChars).trim();
}

/**
 * Download article HTML and extract clean lead paragraphs using Mozilla Readability + JSDOM
 * (with optional CSS selector fallback for custom scrape sources).
 * Uses 8s AbortSignal timeout and never persists raw HTML or full article text.
 */
export async function fetchArticleInvertedPyramidExcerpt(
  url: string,
  clickbaitScore: number,
  contentSelector?: string
): Promise<string | null> {
  try {
    const html = await fetchWithTimeout(
      url,
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      ARTICLE_SCRAPE_TIMEOUT_MS
    );

    // 1. Try Mozilla Readability for clean editorial extraction
    try {
      const dom = new JSDOM(html, { url });
      const reader = new Readability(dom.window.document);
      const parsed = reader.parse();

      if (parsed?.content) {
        const $content = cheerio.load(parsed.content);
        const paragraphTexts: string[] = [];
        $content("p").each((_i, el) => {
          const text = cleanText($content(el).text());
          if (text.length >= 20) paragraphTexts.push(text);
        });

        const combined =
          paragraphTexts.length > 0
            ? paragraphTexts.join("\n\n")
            : parsed.textContent ?? "";

        if (combined.trim().length >= 80) {
          return truncateInvertedPyramid(combined, clickbaitScore);
        }
      }
    } catch {
      // Fall through to Cheerio fallback
    }

    // 2. Fallback to configured CSS content selector or <article>/<main> paragraphs
    const $ = cheerio.load(html);
    $("script, style, nav, header, footer, aside, form").remove();
    const container = contentSelector
      ? $(contentSelector).first()
      : $("article, main").first();
    const scope = container.length > 0 ? container : $("body");

    const paragraphs: string[] = [];
    scope.find("p").each((_i, el) => {
      const t = cleanText($(el).text());
      if (t.length >= 25) paragraphs.push(t);
    });

    const fallbackText =
      paragraphs.length > 0 ? paragraphs.join("\n\n") : cleanText(scope.text());
    if (fallbackText.length < 40) return null;

    return truncateInvertedPyramid(fallbackText, clickbaitScore);
  } catch (error) {
    console.warn(`[sources] Failed to extract article body from ${url}:`, error);
    return null;
  }
}
