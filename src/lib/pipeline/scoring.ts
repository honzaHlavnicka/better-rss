export interface ScorableArticle {
  id: string;
  sourcePriority: number;
  informationDensityScore: number | null;
  language: string;
  publishedAt: Date | null;
}

/**
 * Compute deterministic quality score combining source editorial priority (1-10)
 * and Stage B2 information_density_score (1-10).
 * Czech articles get a tiny tie-breaker (+0.15) when scores are otherwise equal.
 */
export function computeArticleRankScore(article: ScorableArticle): number {
  const priority = Math.max(1, Math.min(10, article.sourcePriority));
  const density = Math.max(
    1,
    Math.min(10, article.informationDensityScore ?? 5)
  );
  const langBonus = article.language.toLowerCase().startsWith("cs") ? 0.15 : 0;
  return priority * 0.55 + density * 0.45 + langBonus;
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
 * Blend an existing cluster embedding with a new article's embedding and L2-normalize
 * so cosine similarity stays accurate as stories evolve over weeks/months.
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
