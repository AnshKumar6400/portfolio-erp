-- Switch the client-scoped sequence key from client_id (uuid) to client_code
-- (the 2-letter initials that actually appear in the number). Keying on the
-- code keeps the visible series unique even when two customers reduce to the
-- same initials. Supersedes the client_id column added in 0011.

ALTER TABLE "app_document_sequence" DROP CONSTRAINT IF EXISTS "app_document_sequence_pk";

ALTER TABLE "app_document_sequence" DROP COLUMN IF EXISTS "client_id";

ALTER TABLE "app_document_sequence"
  ADD COLUMN IF NOT EXISTS "client_code" varchar(8) NOT NULL DEFAULT '';

ALTER TABLE "app_document_sequence"
  ADD CONSTRAINT "app_document_sequence_pk"
  PRIMARY KEY ("org_id", "doc_type", "fy", "client_code", "period_month");
