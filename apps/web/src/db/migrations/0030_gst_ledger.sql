-- GST electronic-ledger snapshots, imported from the GST portal's "Ledger
-- Details" .xlsx export (Cash / Credit / Liability balances by tax head). The
-- portal API is not available, so the accountant downloads the file manually
-- and uploads it; this table is the authoritative GST-portal position over time,
-- reconciled against the ERP-computed GST returns. Strictly ADDITIVE +
-- IDEMPOTENT: one new table, nothing existing changed. Safe to re-run.

CREATE TABLE IF NOT EXISTS "app_gst_ledger_snapshot" (
  "id"                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"             uuid NOT NULL REFERENCES "app_org"("id"),
  -- The date these balances reflect (as captured from the portal).
  "as_of"              date NOT NULL,
  "gstin"              varchar(16),
  "source"             varchar(24) NOT NULL DEFAULT 'portal_xls',
  "file_name"          varchar(255),
  -- Convenience roll-ups for the headline + reconciliation.
  "cash_balance"       numeric(14,2) NOT NULL DEFAULT 0,
  "credit_balance"     numeric(14,2) NOT NULL DEFAULT 0,
  "liability_balance"  numeric(14,2) NOT NULL DEFAULT 0,
  -- Full per-ledger × per-head breakdown as parsed from the file.
  "balances"           jsonb NOT NULL,
  "note"               text,
  "uploaded_by"        text REFERENCES "user"("id"),
  "created_at"         timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "app_gst_ledger_snapshot_org_idx"
  ON "app_gst_ledger_snapshot" ("org_id", "as_of");
