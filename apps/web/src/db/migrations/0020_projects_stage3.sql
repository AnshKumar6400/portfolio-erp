-- Projects/tasks epic — baseline milestone slip (3), task dependencies (4),
-- recurring tasks (5). Strictly ADDITIVE + IDEMPOTENT. Slices 1, 2, 6 need no
-- migration (they reuse 0017 columns). No Frappe tab* touched. Safe to re-run.

-- Slice 3 — original committed milestone due date (preserved across reschedules).
ALTER TABLE "app_project_milestone" ADD COLUMN IF NOT EXISTS "baseline_due_date" timestamp;

-- Slice 5 — recurrence on tasks.
ALTER TABLE "app_task" ADD COLUMN IF NOT EXISTS "recurrence_rule" text;
ALTER TABLE "app_task" ADD COLUMN IF NOT EXISTS "recurrence_parent_id" uuid REFERENCES "app_task"("id");

-- Slice 4 — task dependency edges (taskId blocked by dependsOnTaskId).
CREATE TABLE IF NOT EXISTS "app_task_dependency" (
  "id"                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "task_id"             uuid NOT NULL REFERENCES "app_task"("id") ON DELETE CASCADE,
  "depends_on_task_id"  uuid NOT NULL REFERENCES "app_task"("id") ON DELETE CASCADE,
  "created_at"          timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "app_task_dependency_no_self" CHECK ("task_id" <> "depends_on_task_id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "app_task_dependency_pair_uq"
  ON "app_task_dependency" ("task_id", "depends_on_task_id");
CREATE INDEX IF NOT EXISTS "app_task_dependency_depends_idx"
  ON "app_task_dependency" ("depends_on_task_id");
