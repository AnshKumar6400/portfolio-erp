-- Per-client-per-month document numbering.
-- Adds client_id + period_month to the sequence key so sales documents can be
-- numbered as PREFIX/INITIALS/FY2/MON/SEQ (e.g. RC/UB/26/Jun/001), with the
-- sequence resetting per client per month.
--
-- A primary key cannot contain NULLs, so non client-scoped rows (purchase
-- orders etc.) carry sentinels: client_id = all-zero UUID, period_month = 0.

ALTER TABLE "app_document_sequence"
  ADD COLUMN IF NOT EXISTS "client_id"    uuid    NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  ADD COLUMN IF NOT EXISTS "period_month" integer NOT NULL DEFAULT 0;

-- Rebuild the primary key to include the new key columns.
ALTER TABLE "app_document_sequence" DROP CONSTRAINT IF EXISTS "app_document_sequence_org_id_doc_type_fy_pk";

ALTER TABLE "app_document_sequence"
  ADD CONSTRAINT "app_document_sequence_pk"
  PRIMARY KEY ("org_id", "doc_type", "fy", "client_id", "period_month");
