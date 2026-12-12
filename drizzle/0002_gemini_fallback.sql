-- Non-destructive migration: Gemini Free Tier primary + OpenAI fallback metrics on pipeline_runs

ALTER TABLE "pipeline_runs"
  ADD COLUMN IF NOT EXISTS "primary_requests" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "fallback_requests" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "rate_limit_waits" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "provider_breakdown_json" jsonb;
