-- Non-destructive migration: user roles/permissions/suspension, app_settings singleton, and 4-category triage_feedback context

DO $$
BEGIN
  CREATE TYPE "user_role" AS ENUM ('ADMIN', 'USER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "name" text,
  ADD COLUMN IF NOT EXISTS "role" "user_role" NOT NULL DEFAULT 'USER',
  ADD COLUMN IF NOT EXISTS "is_suspended" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "can_manual_refresh" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "can_view_system" boolean NOT NULL DEFAULT false;

UPDATE "users"
SET
  "role" = 'ADMIN',
  "can_manual_refresh" = true,
  "can_view_system" = true
WHERE lower("email") = 'admin@honzaa.cz';

CREATE TABLE IF NOT EXISTS "app_settings" (
  "id" integer PRIMARY KEY DEFAULT 1 CHECK ("id" = 1),
  "registration_enabled" boolean NOT NULL DEFAULT false,
  "user_refresh_cooldown_minutes" integer NOT NULL DEFAULT 90,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

INSERT INTO "app_settings" ("id", "registration_enabled", "user_refresh_cooldown_minutes")
VALUES (1, false, 90)
ON CONFLICT ("id") DO NOTHING;

ALTER TYPE "triage_feedback_verdict" ADD VALUE IF NOT EXISTS 'CLUSTERING';
ALTER TYPE "triage_feedback_verdict" ADD VALUE IF NOT EXISTS 'REWRITE_QUALITY';

ALTER TABLE "triage_feedback"
  ADD COLUMN IF NOT EXISTS "cluster_headline_cs" text,
  ADD COLUMN IF NOT EXISTS "cluster_perex_cs" text,
  ADD COLUMN IF NOT EXISTS "cluster_sources_json" jsonb;
