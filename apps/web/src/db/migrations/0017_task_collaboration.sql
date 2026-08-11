-- Projects collaboration — Stage 1 (assignment, scheduling, board fields).
-- Strictly ADDITIVE + IDEMPOTENT: new nullable/defaulted columns on app_task +
-- an assignee index. No existing data changed, no Frappe tab* touched. The new
-- status values ('in_progress'/'in_review') need no DDL — status is varchar(32).
-- Safe to re-run.

ALTER TABLE "app_task" ADD COLUMN IF NOT EXISTS "assignee_id" text REFERENCES "user"("id");
ALTER TABLE "app_task" ADD COLUMN IF NOT EXISTS "due_date" timestamp;
ALTER TABLE "app_task" ADD COLUMN IF NOT EXISTS "priority" varchar(8) NOT NULL DEFAULT 'medium';
ALTER TABLE "app_task" ADD COLUMN IF NOT EXISTS "milestone_id" uuid REFERENCES "app_project_milestone"("id");
ALTER TABLE "app_task" ADD COLUMN IF NOT EXISTS "position" double precision NOT NULL DEFAULT 65536;
ALTER TABLE "app_task" ADD COLUMN IF NOT EXISTS "is_blocked" boolean NOT NULL DEFAULT false;
ALTER TABLE "app_task" ADD COLUMN IF NOT EXISTS "blocked_reason" text;
ALTER TABLE "app_task" ADD COLUMN IF NOT EXISTS "last_status_at" timestamp;
ALTER TABLE "app_task" ADD COLUMN IF NOT EXISTS "last_nudged_at" timestamp;

CREATE INDEX IF NOT EXISTS "app_task_assignee_idx" ON "app_task" ("assignee_id");
CREATE INDEX IF NOT EXISTS "app_task_project_status_idx" ON "app_task" ("project_id", "status");
