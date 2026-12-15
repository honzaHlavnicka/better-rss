-- Non-destructive migration: user activity & page-load audit logs

CREATE TABLE IF NOT EXISTS "user_activity_logs" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "event_type" text NOT NULL,
  "path" text NOT NULL,
  "detail" text,
  "ip_address" text,
  "user_agent" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "user_activity_logs_created_idx"
  ON "user_activity_logs" ("created_at" DESC);

CREATE INDEX IF NOT EXISTS "user_activity_logs_user_created_idx"
  ON "user_activity_logs" ("user_id", "created_at" DESC);
