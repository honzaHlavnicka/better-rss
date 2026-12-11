-- Non-destructive migration: SEEN state, publish timestamps, images, triage_feedback, source_health, expanded pipeline_runs

DO $$ BEGIN
  CREATE TYPE "public"."user_article_state_status" AS ENUM('UNREAD', 'SEEN', 'READ');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."triage_feedback_verdict" AS ENUM('FALSE_POSITIVE', 'FALSE_NEGATIVE');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 1. Migrate user_article_states.is_read -> status ('UNREAD' | 'SEEN' | 'READ')
ALTER TABLE "user_article_states"
  ADD COLUMN IF NOT EXISTS "status" "user_article_state_status" DEFAULT 'UNREAD' NOT NULL;

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_article_states' AND column_name = 'is_read'
  ) THEN
    UPDATE "user_article_states"
    SET "status" = CASE WHEN "is_read" = true THEN 'READ'::"user_article_state_status" ELSE 'UNREAD'::"user_article_state_status" END;
    DROP INDEX IF EXISTS "user_article_states_user_read_idx";
    ALTER TABLE "user_article_states" DROP COLUMN "is_read";
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "user_article_states_user_status_idx"
  ON "user_article_states" ("user_id", "status");

-- 2. Extend articles: image_url, rss_snippet, published_at NOT NULL
ALTER TABLE "articles"
  ADD COLUMN IF NOT EXISTS "image_url" text,
  ADD COLUMN IF NOT EXISTS "rss_snippet" text;

UPDATE "articles"
SET "published_at" = COALESCE("published_at", "fetched_at", now())
WHERE "published_at" IS NULL;

ALTER TABLE "articles"
  ALTER COLUMN "published_at" SET DEFAULT now(),
  ALTER COLUMN "published_at" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "articles_source_id_idx"
  ON "articles" ("source_id");

-- 3. Extend story_clusters: image_url, first_published_at, latest_published_at + backfill
ALTER TABLE "story_clusters"
  ADD COLUMN IF NOT EXISTS "image_url" text,
  ADD COLUMN IF NOT EXISTS "first_published_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "latest_published_at" timestamp with time zone;

UPDATE "story_clusters" sc
SET
  "first_published_at" = COALESCE(
    (SELECT MIN(a."published_at") FROM "articles" a WHERE a."cluster_id" = sc."id" AND a."status" = 'PUBLISHED'),
    sc."created_at"
  ),
  "latest_published_at" = COALESCE(
    (SELECT MAX(a."published_at") FROM "articles" a WHERE a."cluster_id" = sc."id" AND a."status" = 'PUBLISHED'),
    sc."updated_at"
  )
WHERE sc."first_published_at" IS NULL OR sc."latest_published_at" IS NULL;

ALTER TABLE "story_clusters"
  ALTER COLUMN "first_published_at" SET DEFAULT now(),
  ALTER COLUMN "first_published_at" SET NOT NULL,
  ALTER COLUMN "latest_published_at" SET DEFAULT now(),
  ALTER COLUMN "latest_published_at" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "story_clusters_latest_pub_idx"
  ON "story_clusters" ("latest_published_at" DESC);

-- 4. Create triage_feedback log table
CREATE TABLE IF NOT EXISTS "triage_feedback" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "article_id" text REFERENCES "articles"("id") ON DELETE SET NULL,
  "cluster_id" text REFERENCES "story_clusters"("id") ON DELETE SET NULL,
  "verdict" "triage_feedback_verdict" NOT NULL,
  "user_note" text,
  "source_id" text NOT NULL,
  "source_name" text NOT NULL,
  "original_title" text NOT NULL,
  "rss_snippet" text,
  "ai_category" text,
  "ai_rejection_reason" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "triage_feedback_created_idx"
  ON "triage_feedback" ("created_at" DESC);
CREATE INDEX IF NOT EXISTS "triage_feedback_verdict_idx"
  ON "triage_feedback" ("verdict");

-- 5. Create source_health table
CREATE TABLE IF NOT EXISTS "source_health" (
  "source_id" text PRIMARY KEY NOT NULL,
  "last_attempt_at" timestamp with time zone,
  "last_success_at" timestamp with time zone,
  "consecutive_failures" integer DEFAULT 0 NOT NULL,
  "last_error" text,
  "total_fetched" integer DEFAULT 0 NOT NULL,
  "total_published" integer DEFAULT 0 NOT NULL,
  "total_junk" integer DEFAULT 0 NOT NULL,
  "total_errors" integer DEFAULT 0 NOT NULL
);

-- 6. Extend pipeline_runs with live stage, progress, cost, and details_json
ALTER TABLE "pipeline_runs"
  ADD COLUMN IF NOT EXISTS "duration_ms" integer,
  ADD COLUMN IF NOT EXISTS "stage" text DEFAULT 'Hotovo' NOT NULL,
  ADD COLUMN IF NOT EXISTS "progress_text" text,
  ADD COLUMN IF NOT EXISTS "sources_total" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "sources_failed" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "url_filtered_count" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "cached_tokens" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "estimated_cost_usd" real DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "error_message" text,
  ADD COLUMN IF NOT EXISTS "details_json" jsonb;
