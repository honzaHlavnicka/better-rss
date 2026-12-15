export type ArticleStateStatus = "UNREAD" | "SEEN" | "READ";
export type UserRole = "ADMIN" | "USER";
export type TriageFeedbackVerdict =
  | "FALSE_POSITIVE"
  | "FALSE_NEGATIVE"
  | "CLUSTERING"
  | "REWRITE_QUALITY";

export interface CurrentUserDTO {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  canManualRefresh: boolean;
  canViewSystem: boolean;
}

export interface ManualRefreshQuotaDTO {
  canRefresh: boolean;
  isAdmin: boolean;
  inCooldown: boolean;
  cooldownMinutes: number;
  lastRunAt: string | null;
  minutesSinceLastRun: number | null;
  retryAfterMinutes: number;
  nextAvailableAt: string | null;
}

export type UserActivityEventType =
  | "PAGE_VIEW"
  | "LOGIN"
  | "FEED_VIEW"
  | "MANUAL_REFRESH"
  | "CLEAR_SEEN"
  | "PASSWORD_CHANGE";

export interface AdminUserDTO {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  isSuspended: boolean;
  canManualRefresh: boolean;
  canViewSystem: boolean;
  createdAt: string;
  lastActivityAt?: string | null;
  activityCount?: number;
}

export interface UserActivityLogDTO {
  id: string;
  userId: string;
  userEmail: string;
  userName: string | null;
  eventType: UserActivityEventType | string;
  path: string;
  detail: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface AppSettingsDTO {
  registrationEnabled: boolean;
  userRefreshCooldownMinutes: number;
  updatedAt: string;
}

export interface FeedbackClusterSourceDTO {
  sourceId: string;
  sourceName: string;
  originalTitle: string;
  url: string;
}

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
  hasFeedback?: boolean;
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
  primaryRequests?: number;
  fallbackRequests?: number;
  rateLimitWaits?: number;
  errorMessage?: string | null;
  detailsJson?: {
    sourceErrors?: Array<{ sourceId: string; error: string }>;
    apiCalls?: number;
    clustersSynthesized?: number;
    b2SkippedCleanCs?: number;
    grayZoneEvaluated?: number;
    grayZoneMerged?: number;
  } | null;
}

export interface TriageFeedbackDTO {
  id: string;
  verdict: TriageFeedbackVerdict;
  userNote: string | null;
  sourceId: string;
  sourceName: string;
  originalTitle: string;
  rssSnippet: string | null;
  aiCategory: string | null;
  aiRejectionReason: string | null;
  clusterHeadlineCs: string | null;
  clusterPerexCs: string | null;
  clusterSourcesJson: FeedbackClusterSourceDTO[] | null;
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
  isAdmin: boolean;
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
      primaryRequests: number;
      fallbackRequests: number;
      rateLimitWaits: number;
      freeSharePct: number;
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
    fallbackModel: string;
    fallbackProvider: string;
    embeddingModel: string;
    embeddingProvider: string;
    geminiConfigured: boolean;
    openaiConfigured: boolean;
    retryPolicy: string;
    triageBatchSize: number;
    rewriteBatchSize: number;
    scrapeConcurrency: number;
    maxArticlesPerRun: number;
    clusterThreshold: number;
    grayZoneThreshold: number;
    clusterWindowDays: number;
    truncateNormalChars: number;
    truncateClickbaitChars: number;
    skipB2CleanCsRule: string;
    urlFilterPatterns: string[];
  };
  feedback: TriageFeedbackDTO[];
}

export type FeedViewMode = "unread" | "read" | "list" | "junk";
