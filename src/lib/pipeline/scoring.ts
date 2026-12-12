export interface ScorableArticle {
  id: string;
  sourcePriority: number;
  informationDensityScore: number | null;
  language: string;
  publishedAt: Date | null;
}

/**
 * Deterministic best-article rank score (no LLM):
 * score = sourcePriority * 0.65 + informationDensityScore * 0.35 + (language === 'cs' ? 0.5 : 0)
 */
export function computeArticleRankScore(article: ScorableArticle): number {
  const priority = Math.max(1, Math.min(10, article.sourcePriority));
  const density = Math.max(
    1,
    Math.min(10, article.informationDensityScore ?? 5)
  );
  const langBonus = article.language.toLowerCase() === "cs" ? 0.5 : 0;
  return priority * 0.65 + density * 0.35 + langBonus;
}

export function selectBestArticleId(
  articles: ScorableArticle[]
): string | null {
  if (articles.length === 0) return null;

  const sorted = [...articles].sort((a, b) => {
    const scoreDiff = computeArticleRankScore(b) - computeArticleRankScore(a);
    if (Math.abs(scoreDiff) > 0.001) return scoreDiff;
    const timeA = a.publishedAt ? a.publishedAt.getTime() : 0;
    const timeB = b.publishedAt ? b.publishedAt.getTime() : 0;
    return timeB - timeA;
  });

  return sorted[0].id;
}

/**
 * Compute cosine similarity between two equal-length vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

/**
 * Extract the first complete Czech/editorial sentence from a perex so embeddings
 * stay tightly focused on the core event without dilution from secondary sentences.
 */
export function extractFirstSentence(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";

  // Match sentence-ending punctuation followed by whitespace and an uppercase letter
  // while ignoring Czech ordinal dates ("11. prosince") and short abbreviations ("č. 5", "tzv.")
  const match = cleaned.match(/^(.{25,}?[.!?])(?:\s+(?=[A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ„"']))/);
  if (match?.[1]) {
    return match[1].trim();
  }
  return cleaned.slice(0, 260).trim();
}

/**
 * Determine whether a clean Czech non-clickbait article can skip Step B2 completely.
 */
export function canSkipB2ForCleanCzech(params: {
  language: string;
  clickbaitScore: number | null;
  needsFetch: boolean;
  rssSnippet: string;
}): boolean {
  if (params.language.toLowerCase() !== "cs") return false;
  if (params.needsFetch) return false;
  if ((params.clickbaitScore ?? 10) > 3) return false;

  const snippet = params.rssSnippet.replace(/\s+/g, " ").trim();
  if (snippet.length < 100) return false;

  // Reject truncated snippets ending with ellipsis or incomplete words
  if (
    snippet.endsWith("...") ||
    snippet.endsWith("…") ||
    /\[…\]$|\[...\]$/.test(snippet)
  ) {
    return false;
  }

  // Must end cleanly with sentence punctuation (optionally followed by quote/bracket)
  if (!/[.!?]["'”’»)]?$/.test(snippet)) {
    return false;
  }

  return true;
}

/**
 * Blend an existing cluster embedding with a new article's embedding and L2-normalize.
 */
export function blendAndNormalizeEmbeddings(
  existing: number[],
  incoming: number[],
  existingArticleCount: number
): number[] {
  const weightExisting = Math.max(1, existingArticleCount);
  const totalWeight = weightExisting + 1;
  const blended = new Array<number>(existing.length);

  let normSq = 0;
  for (let i = 0; i < existing.length; i++) {
    const val = (existing[i] * weightExisting + incoming[i]) / totalWeight;
    blended[i] = val;
    normSq += val * val;
  }

  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < blended.length; i++) {
    blended[i] /= norm;
  }
  return blended;
}
