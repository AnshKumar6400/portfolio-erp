-- Tasks per organization, with CEO-only email-send gate
CREATE TABLE "app_task" (
  "id"               uuid        PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id"           uuid        NOT NULL REFERENCES "app_org"("id"),
  "organization_id"  uuid        NOT NULL REFERENCES "app_organization"("id"),
  "title"            varchar(255) NOT NULL,
  "description"      text,
  "status"           varchar(32) NOT NULL DEFAULT 'open',
  "completion_note"  text,
  "attachments"      jsonb       NOT NULL DEFAULT '[]'::jsonb,
  "completed_by"     text        REFERENCES "user"("id"),
  "completed_at"     timestamp,
  "approval_id"      uuid        REFERENCES "app_approval"("id"),
  "created_by"       text        REFERENCES "user"("id"),
  "created_at"       timestamp   NOT NULL DEFAULT now(),
  "updated_at"       timestamp   NOT NULL DEFAULT now()
);

CREATE INDEX "app_task_org_organization_idx" ON "app_task" ("org_id", "organization_id");
CREATE INDEX "app_task_status_idx"           ON "app_task" ("status");
