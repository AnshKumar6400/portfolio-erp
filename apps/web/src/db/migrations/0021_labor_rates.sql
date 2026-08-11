-- FP&A Phase 2 — labour cost rates per role, used to value time entries for
-- project & customer profitability. Strictly ADDITIVE + IDEMPOTENT: one new
-- table, no existing data changed, no Frappe tab* touched. Safe to re-run.

CREATE TABLE IF NOT EXISTS "app_labor_rate" (
  "id"         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"     uuid NOT NULL REFERENCES "app_org"("id"),
  "role"       "app_role" NOT NULL,
  "cost_rate"  numeric(14,2) NOT NULL DEFAULT 0,
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "app_labor_rate_org_role_uq" ON "app_labor_rate" ("org_id", "role");
