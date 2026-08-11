-- Expense Management — extend app_expense for Expensify-style reimbursements +
-- petty-cash hand bills with receipt proof, GST input-tax-credit capture, and an
-- approve → reimburse workflow. Strictly ADDITIVE + IDEMPOTENT: only new columns
-- on an existing table, every one with a default or nullable, so the existing
-- finance / cash-forecast / balance-sheet queries (amount/status/created_at)
-- keep working and the migration is safe to re-run.

ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "org_id"        uuid REFERENCES "app_org"("id");
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "kind"          varchar(16) NOT NULL DEFAULT 'reimbursement';
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "category"      varchar(48);
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "expense_date"  date;
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "merchant"      varchar(255);
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "gstin"         varchar(16);
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "gst_amount"    numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "itc_eligible"  boolean NOT NULL DEFAULT false;
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "is_tax_invoice" boolean NOT NULL DEFAULT false;
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "payment_method" varchar(24);
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "billable"      boolean NOT NULL DEFAULT false;
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "approver_id"   text REFERENCES "user"("id");
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "decided_at"    timestamp;
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "decision_note" text;
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "paid_at"       timestamp;
ALTER TABLE "app_expense" ADD COLUMN IF NOT EXISTS "payment_ref"   varchar(128);

-- Hot paths: list by org/status and by submitter.
CREATE INDEX IF NOT EXISTS "app_expense_org_status_idx" ON "app_expense" ("org_id", "status");
CREATE INDEX IF NOT EXISTS "app_expense_user_idx" ON "app_expense" ("user_id");
