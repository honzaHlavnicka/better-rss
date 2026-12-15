import {
  pgTable,
  pgEnum,
  text,
  integer,
  real,
  boolean,
  timestamp,
  primaryKey,
  index,
  vector,
  jsonb,
} from "drizzle-orm/pg-core";
import { STORY_CATEGORIES, type StoryCategory } from "@/lib/constants";

export { STORY_CATEGORIES, type StoryCategory };

export const userRoleEnum = pgEnum("user_role", ["ADMIN", "USER"]);

export const articleStatusEnum = pgEnum("article_status", [
  "PUBLISHED",
  "HIDDEN_JUNK",
]);

export const userArticleStateStatusEnum = pgEnum("user_article_state_status", [
  "UNREAD",
  "SEEN",
  "READ",
]);

export const triageFeedbackVerdictEnum = pgEnum("triage_feedback_verdict", [
  "FALSE_POSITIVE",
  "FALSE_NEGATIVE",
  "CLUSTERING",
  "REWRITE_QUALITY",
]);

export type UserRole = "ADMIN" | "USER";
export type UserArticleStateStatus = "UNREAD" | "SEEN" | "READ";
export type TriageFeedbackVerdict =
  | "FALSE_POSITIVE"
  | "FALSE_NEGATIVE"
  | "CLUSTERING"
  | "REWRITE_QUALITY";

export interface FeedbackClusterSourceSnapshot {
  sourceId: string;
  sourceName: string;
  originalTitle: string;
  url: string;
}

export const users = pgTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  email: text("email").notNull().unique(),
  name: text("name"),
  passwordHash: text("password_hash").notNull(),
  role: userRoleEnum("role").notNull().default("USER"),
  isSuspended: boolean("is_suspended").notNull().default(false),
  canManualRefresh: boolean("can_manual_refresh").notNull().default(false),
  canViewSystem: boolean("can_view_system").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const appSettings = pgTable("app_settings", {
  id: integer("id").primaryKey().default(1),
  registrationEnabled: boolean("registration_enabled").notNull().default(false),
  userRefreshCooldownMinutes: integer("user_refresh_cooldown_minutes")
    .notNull()
    .default(90),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const storyClusters = pgTable(
  "story_clusters",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    headlineCs: text("headline_cs").notNull(),
    perexCs: text("perex_cs").notNull(),
    category: text("category").notNull().default("Ostatní"),
    embedding: vector("embedding", { dimensions: 1536 }).notNull(),
    bestArticleId: text("best_article_id"),
    imageUrl: text("image_url"),
    firstPublishedAt: timestamp("first_published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    latestPublishedAt: timestamp("latest_published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("story_clusters_embedding_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops")
    ),
    index("story_clusters_updated_at_idx").on(table.updatedAt),
    index("story_clusters_latest_pub_idx").on(table.latestPublishedAt),
    index("story_clusters_category_idx").on(table.category),
  ]
);

export const articles = pgTable(
  "articles",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    clusterId: text("cluster_id").references(() => storyClusters.id, {
      onDelete: "set null",
    }),
    sourceId: text("source_id").notNull(),
    sourceName: text("source_name").notNull(),
    sourcePriority: integer("source_priority").notNull().default(5),
    originalTitle: text("original_title").notNull(),
    url: text("url").notNull().unique(),
    language: text("language").notNull().default("cs"),
    status: articleStatusEnum("status").notNull().default("PUBLISHED"),
    rejectionReason: text("rejection_reason"),
    rssSnippet: text("rss_snippet"),
    extractedFacts: text("extracted_facts"),
    informationDensityScore: integer("information_density_score"),
    imageUrl: text("image_url"),
    publishedAt: timestamp("published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("articles_cluster_id_idx").on(table.clusterId),
    index("articles_status_fetched_idx").on(table.status, table.fetchedAt),
    index("articles_source_id_idx").on(table.sourceId),
  ]
);

export const userArticleStates = pgTable(
  "user_article_states",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clusterId: text("cluster_id")
      .notNull()
      .references(() => storyClusters.id, { onDelete: "cascade" }),
    status: userArticleStateStatusEnum("status").notNull().default("UNREAD"),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.clusterId] }),
    index("user_article_states_user_status_idx").on(
      table.userId,
      table.status
    ),
  ]
);

export const userLists = pgTable(
  "user_lists",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("user_lists_user_id_idx").on(table.userId)]
);

export const userListItems = pgTable(
  "user_list_items",
  {
    listId: text("list_id")
      .notNull()
      .references(() => userLists.id, { onDelete: "cascade" }),
    clusterId: text("cluster_id")
      .notNull()
      .references(() => storyClusters.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.listId, table.clusterId] }),
    index("user_list_items_cluster_idx").on(table.clusterId),
  ]
);

export const triageFeedback = pgTable(
  "triage_feedback",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    articleId: text("article_id").references(() => articles.id, {
      onDelete: "set null",
    }),
    clusterId: text("cluster_id").references(() => storyClusters.id, {
      onDelete: "set null",
    }),
    verdict: triageFeedbackVerdictEnum("verdict").notNull(),
    userNote: text("user_note"),
    sourceId: text("source_id").notNull(),
    sourceName: text("source_name").notNull(),
    originalTitle: text("original_title").notNull(),
    rssSnippet: text("rss_snippet"),
    aiCategory: text("ai_category"),
    aiRejectionReason: text("ai_rejection_reason"),
    clusterHeadlineCs: text("cluster_headline_cs"),
    clusterPerexCs: text("cluster_perex_cs"),
    clusterSourcesJson: jsonb("cluster_sources_json").$type<
      FeedbackClusterSourceSnapshot[] | null
    >(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("triage_feedback_created_idx").on(table.createdAt),
    index("triage_feedback_verdict_idx").on(table.verdict),
  ]
);

export const sourceHealth = pgTable("source_health", {
  sourceId: text("source_id").primaryKey(),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  lastError: text("last_error"),
  totalFetched: integer("total_fetched").notNull().default(0),
  totalPublished: integer("total_published").notNull().default(0),
  totalJunk: integer("total_junk").notNull().default(0),
  totalErrors: integer("total_errors").notNull().default(0),
});

export interface ProviderBreakdown {
  gemini: {
    calls: number;
    promptTokens: number;
    cachedTokens: number;
    completionTokens: number;
    reasoningTokens: number;
    costUsd: number;
  };
  openai: {
    calls: number;
    promptTokens: number;
    cachedTokens: number;
    completionTokens: number;
    reasoningTokens: number;
    embedTokens: number;
    costUsd: number;
  };
}

export interface PipelineRunDetails {
  sourceErrors: Array<{ sourceId: string; error: string }>;
  apiCalls?: number;
  clustersSynthesized?: number;
  b2SkippedCleanCs?: number;
  grayZoneEvaluated?: number;
  grayZoneMerged?: number;
}

export const pipelineRuns = pgTable(
  "pipeline_runs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    durationMs: integer("duration_ms"),
    status: text("status").notNull().default("RUNNING"),
    trigger: text("trigger").notNull().default("cron"),
    stage: text("stage").notNull().default("Spouštím"),
    progressText: text("progress_text"),
    sourcesTotal: integer("sources_total").notNull().default(0),
    sourcesFailed: integer("sources_failed").notNull().default(0),
    fetchedCount: integer("fetched_count").notNull().default(0),
    newArticlesCount: integer("new_articles_count").notNull().default(0),
    urlFilteredCount: integer("url_filtered_count").notNull().default(0),
    publishedCount: integer("published_count").notNull().default(0),
    junkCount: integer("junk_count").notNull().default(0),
    clustersCreated: integer("clusters_created").notNull().default(0),
    clustersUpdated: integer("clusters_updated").notNull().default(0),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    cachedTokens: integer("cached_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    embeddingTokens: integer("embedding_tokens").notNull().default(0),
    estimatedCostUsd: real("estimated_cost_usd").notNull().default(0),
    primaryRequests: integer("primary_requests").notNull().default(0),
    fallbackRequests: integer("fallback_requests").notNull().default(0),
    rateLimitWaits: integer("rate_limit_waits").notNull().default(0),
    providerBreakdownJson: jsonb(
      "provider_breakdown_json"
    ).$type<ProviderBreakdown | null>(),
    errorMessage: text("error_message"),
    errorSummary: text("error_summary"),
    detailsJson: jsonb("details_json").$type<PipelineRunDetails | null>(),
  },
  (table) => [index("pipeline_runs_started_at_idx").on(table.startedAt)]
);

export type UserActivityEventType =
  | "PAGE_VIEW"
  | "LOGIN"
  | "FEED_VIEW"
  | "MANUAL_REFRESH"
  | "CLEAR_SEEN"
  | "PASSWORD_CHANGE";

export const userActivityLogs = pgTable(
  "user_activity_logs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    path: text("path").notNull(),
    detail: text("detail"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("user_activity_logs_created_idx").on(table.createdAt),
    index("user_activity_logs_user_created_idx").on(
      table.userId,
      table.createdAt
    ),
  ]
);

export type User = typeof users.$inferSelect;
export type AppSettings = typeof appSettings.$inferSelect;
export type StoryCluster = typeof storyClusters.$inferSelect;
export type Article = typeof articles.$inferSelect;
export type UserArticleState = typeof userArticleStates.$inferSelect;
export type UserList = typeof userLists.$inferSelect;
export type UserListItem = typeof userListItems.$inferSelect;
export type TriageFeedback = typeof triageFeedback.$inferSelect;
export type SourceHealth = typeof sourceHealth.$inferSelect;
export type PipelineRun = typeof pipelineRuns.$inferSelect;
export type UserActivityLog = typeof userActivityLogs.$inferSelect;
