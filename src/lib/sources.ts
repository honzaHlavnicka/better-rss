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
  rssOnly: z.boolean().optional().default(false),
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
  imageUrl: string | null;
  publishedAt: Date;
  rssOnly: boolean;
  contentSelector?: string;
}

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const RSS_USER_AGENT =
  "Mozilla/5.0 (compatible; PrehledRSS/1.0; +https://news.honzaa.cz)";

const FEED_TIMEOUT_MS = 12_000;
const ARTICLE_SCRAPE_TIMEOUT_MS = 8_000;

/**
 * Krok 0: Deterministický URL pre-filtr pro zjevný balast (0 LLM tokenů).
 */
export const JUNK_URL_PATTERNS: RegExp[] = [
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
export function normalizeArticleUrl(
  rawUrl: string,
  baseUrl?: string
): string | null {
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

    if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validate and normalize an HTTPS image URL, filtering out tracking pixels and SVGs.
 */
export function extractValidHttpsImageUrl(
  rawUrl: string | undefined | null,
  baseUrl?: string
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("data:")) return null;

  try {
    const parsed = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (parsed.protocol !== "https:") return null;

    const lowerPath = parsed.pathname.toLowerCase();
    const lowerFull = parsed.toString().toLowerCase();
    if (
      lowerPath.endsWith(".svg") ||
      lowerPath.endsWith(".ico") ||
      lowerFull.includes("1x1") ||
      lowerFull.includes("pixel.") ||
      lowerFull.includes("feedburner.com/~ff") ||
      lowerFull.includes("doubleclick.net") ||
      lowerFull.includes("google-analytics.com")
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Clamp publication timestamp to prevent malformed future dates / broken timezones.
 */
export function safePublishedDate(
  dateInput: string | Date | null | undefined,
  now: Date = new Date()
): Date {
  if (!dateInput) return now;
  const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) return now;
  return parsed.getTime() <= now.getTime() ? parsed : now;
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

/**
 * Sanitize broken RSS XML (e.g. unescaped '&' in query strings on kurzy.cz or invalid control chars).
 */
export function sanitizeRssXml(rawXml: string): string {
  return rawXml
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, "&amp;")
    .replace(
      /(<\?xml[^>]+encoding=["'])([^"']+)(["'][^>]*\?>)/i,
      "$1utf-8$3"
    );
}

function decodeBufferWithXmlEncoding(
  buffer: ArrayBuffer,
  contentTypeHeader: string | null
): string {
  // Sniff ASCII header for XML encoding declaration or HTTP charset
  const latinHead = new TextDecoder("latin1").decode(buffer.slice(0, 512));
  const xmlEncMatch = latinHead.match(/<\?xml[^>]+encoding=["']([^"']+)["']/i);
  const ctCharsetMatch = contentTypeHeader?.match(/charset=([^\s;]+)/i);
  const candidate = (xmlEncMatch?.[1] ?? ctCharsetMatch?.[1] ?? "utf-8")
    .trim()
    .toLowerCase();

  try {
    return new TextDecoder(candidate).decode(buffer);
  } catch {
    return new TextDecoder("utf-8").decode(buffer);
  }
}

async function fetchBufferWithFallback(
  url: string,
  accept: string,
  timeoutMs: number,
  preferRssUa: boolean
): Promise<{ buffer: ArrayBuffer; contentType: string | null }> {
  const agents = preferRssUa
    ? [RSS_USER_AGENT, BROWSER_USER_AGENT]
    : [BROWSER_USER_AGENT];

  let lastError: Error | null = null;

  for (let i = 0; i < agents.length; i++) {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent": agents[i],
        Accept: accept,
        "Accept-Language": "cs-CZ,cs;q=0.9,en;q=0.8",
      },
      redirect: "follow",
    });

    if (response.ok) {
      return {
        buffer: await response.arrayBuffer(),
        contentType: response.headers.get("content-type"),
      };
    }

    lastError = new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    if ((response.status === 403 || response.status === 406) && i < agents.length - 1) {
      continue;
    }
    throw lastError;
  }

  throw lastError ?? new Error("Fetch failed");
}

/**
 * Deterministic RSS image extraction priority:
 * 1. media:content
 * 2. media:thumbnail
 * 3. enclosure (type starting with image/)
 * 4. first <img src="https://..."> in content:encoded / content / description
 */
function extractRssItemImageUrl(
  entry: Record<string, unknown>,
  baseUrl: string
): string | null {
  const pickFromMediaField = (field: unknown): string | null => {
    if (!field) return null;
    const list = Array.isArray(field) ? field : [field];
    for (const item of list) {
      if (typeof item === "string") {
        const valid = extractValidHttpsImageUrl(item, baseUrl);
        if (valid) return valid;
      } else if (item && typeof item === "object") {
        const obj = item as {
          $?: { url?: string; medium?: string; type?: string };
          url?: string;
        };
        const medium = obj.$?.medium?.toLowerCase();
        const type = obj.$?.type?.toLowerCase();
        if (medium && medium !== "image") continue;
        if (type && !type.startsWith("image/")) continue;
        const candidate = obj.$?.url ?? obj.url;
        const valid = extractValidHttpsImageUrl(candidate, baseUrl);
        if (valid) return valid;
      }
    }
    return null;
  };

  // 1. media:content
  const fromMediaContent = pickFromMediaField(entry["media:content"]);
  if (fromMediaContent) return fromMediaContent;

  // 2. media:thumbnail
  const fromMediaThumb = pickFromMediaField(entry["media:thumbnail"]);
  if (fromMediaThumb) return fromMediaThumb;

  // 3. enclosure (type starts with image/)
  const enclosure = entry.enclosure as
    | { url?: string; type?: string }
    | undefined;
  if (
    enclosure?.url &&
    (!enclosure.type || enclosure.type.toLowerCase().startsWith("image/"))
  ) {
    const valid = extractValidHttpsImageUrl(enclosure.url, baseUrl);
    if (valid) return valid;
  }

  // 4. First <img src="https://..."> in content:encoded / content / description / summary
  const htmlFields = [
    entry["content:encoded"],
    entry.content,
    entry.description,
    entry.summary,
  ];
  for (const field of htmlFields) {
    if (typeof field !== "string" || !field.includes("<img")) continue;
    const match = field.match(/<img[^>]+src=["'](https:\/\/[^"']+)["']/i);
    if (match?.[1]) {
      const valid = extractValidHttpsImageUrl(match[1], baseUrl);
      if (valid) return valid;
    }
  }

  return null;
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
  const { buffer, contentType } = await fetchBufferWithFallback(
    source.url,
    "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
    FEED_TIMEOUT_MS,
    true
  );

  const decoded = decodeBufferWithXmlEncoding(buffer, contentType);
  const sanitizedXml = sanitizeRssXml(decoded);

  const parser = new Parser({
    timeout: FEED_TIMEOUT_MS,
    customFields: {
      item: [
        "description",
        "summary",
        "content:encoded",
        ["media:content", "media:content", { keepArray: true }],
        ["media:thumbnail", "media:thumbnail", { keepArray: true }],
      ],
    },
  });

  const feed = await parser.parseString(sanitizedXml);
  const items: RawFeedItem[] = [];
  const seenInFeed = new Set<string>();
  const now = new Date();

  for (const entry of feed.items ?? []) {
    const rawLink = entry.link ?? entry.guid;
    if (!rawLink) continue;
    const normalizedUrl = normalizeArticleUrl(rawLink, source.url);
    if (!normalizedUrl || seenInFeed.has(normalizedUrl)) continue;
    seenInFeed.add(normalizedUrl);

    const title = cleanText(entry.title);
    if (!title) continue;

    const record = entry as unknown as Record<string, unknown>;
    const snippetSource =
      entry.contentSnippet ||
      entry.summary ||
      (typeof record.description === "string" ? record.description : "") ||
      entry.content ||
      "";
    const rssSnippet = cleanText(snippetSource).slice(0, 600);
    const imageUrl = extractRssItemImageUrl(record, normalizedUrl);
    const publishedAt = safePublishedDate(entry.isoDate ?? entry.pubDate, now);

    items.push({
      sourceId: source.id,
      sourceName: source.name,
      sourcePriority: source.priority,
      language: source.language,
      originalTitle: title,
      url: normalizedUrl,
      rssSnippet,
      imageUrl,
      publishedAt,
      rssOnly: Boolean(source.rssOnly),
    });
  }

  return items;
}

/**
 * Parse Czech date strings like "11. 12. 2026" (including non-breaking spaces)
 * into a local noon Date clamped to now for today's items.
 */
export function parseCzechCardDate(
  rawText: string | null | undefined,
  now: Date = new Date()
): Date | null {
  if (!rawText) return null;
  const normalized = rawText.replace(/\u00a0/g, " ");
  const dateMatch = normalized.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (!dateMatch) return null;
  const [, day, month, year] = dateMatch;
  const candidate = new Date(Number(year), Number(month) - 1, Number(day), 12, 0, 0);
  if (Number.isNaN(candidate.getTime())) return null;
  return safePublishedDate(candidate, now);
}

async function fetchScrapeSource(source: SourceConfig): Promise<RawFeedItem[]> {
  if (!source.selectors) {
    throw new Error(`Scrape source "${source.id}" is missing selectors config`);
  }

  const { buffer, contentType } = await fetchBufferWithFallback(
    source.url,
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    FEED_TIMEOUT_MS,
    false
  );
  const html = decodeBufferWithXmlEncoding(buffer, contentType);
  const $ = cheerio.load(html);
  const items: RawFeedItem[] = [];
  const seenInPage = new Set<string>();
  const now = new Date();
  const MAX_SCRAPE_ITEMS = 25;

  $(source.selectors.listItem).each((_idx, el) => {
    if (items.length >= MAX_SCRAPE_ITEMS) return false;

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

    const rawImg =
      node.find("img").first().attr("src") ??
      node.find("img").first().attr("data-src");
    const imageUrl = extractValidHttpsImageUrl(rawImg, source.url);

    // Extract ISO datetime attribute or Czech DD. MM. YYYY date (incl. NBSP)
    let parsedDate: Date | null = null;
    const timeAttr = node.find("time").first().attr("datetime");
    if (timeAttr) {
      parsedDate = safePublishedDate(timeAttr, now);
    } else {
      const dateText =
        node.find(".date, time").first().text() || node.text();
      parsedDate = parseCzechCardDate(dateText, now);
    }

    items.push({
      sourceId: source.id,
      sourceName: source.name,
      sourcePriority: source.priority,
      language: source.language,
      originalTitle: titleText,
      url: normalizedUrl,
      rssSnippet: snippetText,
      imageUrl,
      publishedAt: safePublishedDate(parsedDate, now),
      rssOnly: Boolean(source.rssOnly),
      contentSelector: source.selectors!.content,
    });
  });

  return items;
}

/**
 * Inverted-pyramid truncation:
 * - Default (clickbait_score < 7): first 3 paragraphs, max 2,000 chars.
 * - High clickbait (clickbait_score >= 7): allow deeper paragraphs up to 3,500 chars.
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

export interface ArticleScrapeResult {
  excerpt: string | null;
  imageUrl: string | null;
}

/**
 * Download article HTML, extract lead paragraphs (inverted pyramid) AND og:image / twitter:image.
 * Uses 8s AbortSignal timeout and silently falls back on 403/timeout without noisy stack traces.
 */
export async function fetchArticleInvertedPyramidExcerpt(
  url: string,
  clickbaitScore: number,
  contentSelector?: string
): Promise<ArticleScrapeResult> {
  try {
    const { buffer, contentType } = await fetchBufferWithFallback(
      url,
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      ARTICLE_SCRAPE_TIMEOUT_MS,
      false
    );
    const html = decodeBufferWithXmlEncoding(buffer, contentType);
    const $ = cheerio.load(html);

    // Extract og:image / twitter:image deterministically while we have the HTML
    const rawMetaImage =
      $('meta[property="og:image"]').attr("content") ??
      $('meta[name="og:image"]').attr("content") ??
      $('meta[name="twitter:image"]').attr("content") ??
      $('meta[property="twitter:image"]').attr("content");
    const imageUrl = extractValidHttpsImageUrl(rawMetaImage, url);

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
          return {
            excerpt: truncateInvertedPyramid(combined, clickbaitScore),
            imageUrl,
          };
        }
      }
    } catch {
      // Fall through to Cheerio fallback
    }

    // 2. Fallback to configured CSS content selector or <article>/<main> paragraphs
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
    if (fallbackText.length < 40) {
      return { excerpt: null, imageUrl };
    }

    return {
      excerpt: truncateInvertedPyramid(fallbackText, clickbaitScore),
      imageUrl,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[sources] Scrape fallback to snippet (${reason}): ${url}`);
    return { excerpt: null, imageUrl: null };
  }
}
