-- FP&A Phase 3 — annual budgets per category, used for Budget-vs-Actual variance
-- on /finance. Strictly ADDITIVE + IDEMPOTENT: one new table, no existing data
-- changed, no Frappe tab* touched. Safe to re-run.
--
-- A budget row is one amount for a (fiscal year, category) — and optionally a
-- period (default 'annual') and business unit (default NULL = all). Actuals are
-- read live from invoices / vendor bills / expenses / inventory consumption; the
-- variance is computed in the query layer, never stored.

CREATE TABLE IF NOT EXISTS "app_budget" (
  "id"            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"        uuid NOT NULL REFERENCES "app_org"("id"),
  "fy"            varchar(7) NOT NULL,
  "period"        varchar(7) NOT NULL DEFAULT 'annual',
  "category"      varchar(48) NOT NULL,
  "business_unit" "app_business_unit",
  "amount"        numeric(14,2) NOT NULL DEFAULT 0,
  "updated_at"    timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "app_budget_org_fy_period_cat_uq"
  ON "app_budget" ("org_id", "fy", "period", "category");
