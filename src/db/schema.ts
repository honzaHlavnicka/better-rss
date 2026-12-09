import {
  pgTable,
  pgEnum,
  text,
  integer,
  boolean,
  timestamp,
  primaryKey,
  index,
  vector,
} from "drizzle-orm/pg-core";

export const articleStatusEnum = pgEnum("article_status", [
  "PUBLISHED",
  "HIDDEN_JUNK",
]);

import { STORY_CATEGORIES, type StoryCategory } from "@/lib/constants";

export { STORY_CATEGORIES, type StoryCategory };

export const users = pgTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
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
    extractedFacts: text("extracted_facts"),
    informationDensityScore: integer("information_density_score"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("articles_cluster_id_idx").on(table.clusterId),
    index("articles_status_fetched_idx").on(table.status, table.fetchedAt),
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
    isRead: boolean("is_read").notNull().default(false),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.clusterId] }),
    index("user_article_states_user_read_idx").on(table.userId, table.isRead),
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
    status: text("status").notNull().default("RUNNING"),
    trigger: text("trigger").notNull().default("cron"),
    fetchedCount: integer("fetched_count").notNull().default(0),
    newArticlesCount: integer("new_articles_count").notNull().default(0),
    publishedCount: integer("published_count").notNull().default(0),
    junkCount: integer("junk_count").notNull().default(0),
    clustersCreated: integer("clusters_created").notNull().default(0),
    clustersUpdated: integer("clusters_updated").notNull().default(0),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    embeddingTokens: integer("embedding_tokens").notNull().default(0),
    errorSummary: text("error_summary"),
  },
  (table) => [index("pipeline_runs_started_at_idx").on(table.startedAt)]
);

export type User = typeof users.$inferSelect;
export type StoryCluster = typeof storyClusters.$inferSelect;
export type Article = typeof articles.$inferSelect;
export type UserArticleState = typeof userArticleStates.$inferSelect;
export type UserList = typeof userLists.$inferSelect;
export type UserListItem = typeof userListItems.$inferSelect;
export type PipelineRun = typeof pipelineRuns.$inferSelect;
