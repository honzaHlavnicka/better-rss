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
