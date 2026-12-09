CREATE EXTENSION IF NOT EXISTS vector;

DO $$ BEGIN
  CREATE TYPE "public"."article_status" AS ENUM('PUBLISHED', 'HIDDEN_JUNK');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "users" (
  "id" text PRIMARY KEY NOT NULL,
  "email" text NOT NULL UNIQUE,
  "password_hash" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "story_clusters" (
  "id" text PRIMARY KEY NOT NULL,
  "headline_cs" text NOT NULL,
  "perex_cs" text NOT NULL,
  "category" text DEFAULT 'Ostatní' NOT NULL,
  "embedding" vector(1536) NOT NULL,
  "best_article_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "articles" (
  "id" text PRIMARY KEY NOT NULL,
  "cluster_id" text REFERENCES "story_clusters"("id") ON DELETE SET NULL,
  "source_id" text NOT NULL,
  "source_name" text NOT NULL,
  "source_priority" integer DEFAULT 5 NOT NULL,
  "original_title" text NOT NULL,
  "url" text NOT NULL UNIQUE,
  "language" text DEFAULT 'cs' NOT NULL,
  "status" "article_status" DEFAULT 'PUBLISHED' NOT NULL,
  "rejection_reason" text,
  "extracted_facts" text,
  "information_density_score" integer,
  "published_at" timestamp with time zone,
  "fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "user_article_states" (
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "cluster_id" text NOT NULL REFERENCES "story_clusters"("id") ON DELETE CASCADE,
  "is_read" boolean DEFAULT false NOT NULL,
  "read_at" timestamp with time zone,
  CONSTRAINT "user_article_states_user_id_cluster_id_pk" PRIMARY KEY("user_id", "cluster_id")
);

CREATE TABLE IF NOT EXISTS "user_lists" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "user_list_items" (
  "list_id" text NOT NULL REFERENCES "user_lists"("id") ON DELETE CASCADE,
  "cluster_id" text NOT NULL REFERENCES "story_clusters"("id") ON DELETE CASCADE,
  "added_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "user_list_items_list_id_cluster_id_pk" PRIMARY KEY("list_id", "cluster_id")
);

CREATE TABLE IF NOT EXISTS "pipeline_runs" (
  "id" text PRIMARY KEY NOT NULL,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone,
  "status" text DEFAULT 'RUNNING' NOT NULL,
  "trigger" text DEFAULT 'cron' NOT NULL,
  "fetched_count" integer DEFAULT 0 NOT NULL,
  "new_articles_count" integer DEFAULT 0 NOT NULL,
  "published_count" integer DEFAULT 0 NOT NULL,
  "junk_count" integer DEFAULT 0 NOT NULL,
  "clusters_created" integer DEFAULT 0 NOT NULL,
  "clusters_updated" integer DEFAULT 0 NOT NULL,
  "prompt_tokens" integer DEFAULT 0 NOT NULL,
  "completion_tokens" integer DEFAULT 0 NOT NULL,
  "embedding_tokens" integer DEFAULT 0 NOT NULL,
  "error_summary" text
);

CREATE INDEX IF NOT EXISTS "story_clusters_embedding_idx"
  ON "story_clusters" USING hnsw ("embedding" vector_cosine_ops);
CREATE INDEX IF NOT EXISTS "story_clusters_updated_at_idx"
  ON "story_clusters" ("updated_at" DESC);
CREATE INDEX IF NOT EXISTS "story_clusters_category_idx"
  ON "story_clusters" ("category");

CREATE INDEX IF NOT EXISTS "articles_cluster_id_idx"
  ON "articles" ("cluster_id");
CREATE INDEX IF NOT EXISTS "articles_status_fetched_idx"
  ON "articles" ("status", "fetched_at" DESC);

CREATE INDEX IF NOT EXISTS "user_article_states_user_read_idx"
  ON "user_article_states" ("user_id", "is_read");

CREATE INDEX IF NOT EXISTS "user_lists_user_id_idx"
  ON "user_lists" ("user_id");

CREATE INDEX IF NOT EXISTS "user_list_items_cluster_idx"
  ON "user_list_items" ("cluster_id");

CREATE INDEX IF NOT EXISTS "pipeline_runs_started_at_idx"
  ON "pipeline_runs" ("started_at" DESC);
