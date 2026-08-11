-- Link tasks to projects: a project is the umbrella, tasks are work items inside it.
-- organization_id becomes nullable so a project-only (internal) task needs no client org.
ALTER TABLE "app_task" ADD COLUMN "project_id" uuid REFERENCES "app_project"("id") ON DELETE CASCADE;
ALTER TABLE "app_task" ALTER COLUMN "organization_id" DROP NOT NULL;
CREATE INDEX "app_task_project_idx" ON "app_task" ("project_id");
