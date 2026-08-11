-- Manual journal entries for the double-entry general ledger. The bulk of the
-- ledger is auto-posted from subledger documents (invoices, bills, payments,
-- expenses) by the pure posting-rules engine; these two tables hold the manual
-- adjusting / accrual / reclass entries an accountant books directly against
-- chart-of-account codes. Strictly ADDITIVE + IDEMPOTENT: two new tables only,
-- nothing existing changed. Safe to re-run.

CREATE TABLE IF NOT EXISTS "app_journal_entry" (
  "id"          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"      uuid NOT NULL REFERENCES "app_org"("id"),
  "entry_date"  date NOT NULL,
  "narration"   text,
  "source"      varchar(32) NOT NULL DEFAULT 'manual',
  "reference"   varchar(64),
  "created_by"  text REFERENCES "user"("id"),
  "created_at"  timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "app_journal_line" (
  "id"          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "entry_id"    uuid NOT NULL REFERENCES "app_journal_entry"("id") ON DELETE CASCADE,
  "account_code" varchar(8) NOT NULL,
  "debit"       numeric(14,2) NOT NULL DEFAULT 0,
  "credit"      numeric(14,2) NOT NULL DEFAULT 0,
  "narration"   text
);

CREATE INDEX IF NOT EXISTS "app_journal_entry_org_idx" ON "app_journal_entry" ("org_id", "entry_date");
CREATE INDEX IF NOT EXISTS "app_journal_line_entry_idx" ON "app_journal_line" ("entry_id");
