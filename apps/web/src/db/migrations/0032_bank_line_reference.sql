-- Bank reconciliation — store the cheque / reference number ("Chq /Ref No.")
-- carried by the Kotak Account Statement CSV, so imported statement lines keep
-- their bank reference for matching against ledger entries. Strictly ADDITIVE +
-- IDEMPOTENT: one nullable column, nothing existing changed. Safe to re-run.

ALTER TABLE "app_bank_statement_line" ADD COLUMN IF NOT EXISTS "reference" text;
