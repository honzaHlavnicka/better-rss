export type ArticleStateStatus = "UNREAD" | "SEEN" | "READ";

export interface StoryArticleDTO {
  id: string;
  clusterId: string | null;
  sourceId: string;
  sourceName: string;
  sourcePriority: number;
  originalTitle: string;
  url: string;
  language: string;
  informationDensityScore: number | null;
  imageUrl: string | null;
  publishedAt: string;
  fetchedAt: string;
}

export interface StoryClusterDTO {
  id: string;
  headlineCs: string;
  perexCs: string;
  category: string;
  bestArticleId: string | null;
  imageUrl: string | null;
  firstPublishedAt: string;
  latestPublishedAt: string;
  createdAt: string;
  updatedAt: string;
  stateStatus: ArticleStateStatus;
  isRead: boolean;
  readAt: string | null;
  articles: StoryArticleDTO[];
  listIds: string[];
}

export interface UserListDTO {
  id: string;
  name: string;
  createdAt: string;
  itemCount: number;
}

export interface JunkArticleDTO {
  id: string;
  sourceId: string;
  sourceName: string;
  originalTitle: string;
  url: string;
  language: string;
  rejectionReason: string | null;
  publishedAt: string;
  fetchedAt: string;
}

export interface PipelineRunDTO {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs?: number | null;
  status: string;
  trigger?: string;
  stage?: string;
  progressText?: string | null;
  sourcesTotal?: number;
  sourcesFailed?: number;
  fetchedCount?: number;
  newArticlesCount?: number;
  urlFilteredCount?: number;
  publishedCount: number;
  junkCount: number;
  clustersCreated?: number;
  clustersUpdated?: number;
  promptTokens: number;
  cachedTokens?: number;
  completionTokens: number;
  embeddingTokens: number;
  estimatedCostUsd?: number;
  errorMessage?: string | null;
  detailsJson?: {
    sourceErrors?: Array<{ sourceId: string; error: string }>;
    apiCalls?: number;
    clustersSynthesized?: number;
  } | null;
}

export interface TriageFeedbackDTO {
  id: string;
  verdict: "FALSE_POSITIVE" | "FALSE_NEGATIVE";
  userNote: string | null;
  sourceId: string;
  sourceName: string;
  originalTitle: string;
  rssSnippet: string | null;
  aiCategory: string | null;
  aiRejectionReason: string | null;
  createdAt: string;
}

export interface SystemSourceDTO {
  id: string;
  name: string;
  type: "rss" | "scrape";
  rssOnly: boolean;
  url: string;
  language: string;
  priority: number;
  status: "OK" | "WARN" | "ERROR" | "IDLE";
  consecutiveFailures: number;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  totalFetched: number;
  totalPublished: number;
  totalJunk: number;
  junkRate: number;
  totalErrors: number;
}

export interface SystemDashboardDTO {
  summary: {
    articlesTotal: number;
    articles24h: number;
    articles7d: number;
    publishedTotal: number;
    junkAiTotal: number;
    junkUrlTotal: number;
    tokens30d: {
      prompt: number;
      cached: number;
      completion: number;
      embed: number;
      total: number;
      estimatedCostUsd: number;
      runsCount: number;
    };
    sourcesTotal: number;
    sourcesHealthy: number;
    sourcesFailing: number;
  };
  sources: SystemSourceDTO[];
  runs: PipelineRunDTO[];
  config: {
    triageModel: string;
    triageProvider: string;
    rewriteModel: string;
    rewriteProvider: string;
    embeddingModel: string;
    embeddingProvider: string;
    triageBatchSize: number;
    rewriteBatchSize: number;
    rewriteConcurrency: number;
    scrapeConcurrency: number;
    maxArticlesPerRun: number;
    clusterThreshold: number;
    clusterWindowDays: number;
    truncateNormalChars: number;
    truncateClickbaitChars: number;
    urlFilterPatterns: string[];
  };
  feedback: TriageFeedbackDTO[];
}

export type FeedViewMode = "unread" | "read" | "list" | "junk";
