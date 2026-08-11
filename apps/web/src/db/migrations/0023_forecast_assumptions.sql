-- FP&A Phase 4 — scenario / driver-based forecast assumptions. Powers the
-- Base/Best/Worst scenario model, probability-weighted expected value,
-- unit economics and contribution-margin break-even on /finance. Strictly
-- ADDITIVE + IDEMPOTENT: one new table, no existing data changed, no Frappe
-- tab* touched. Safe to re-run.
--
-- One row = one (driver, scenario) assumption value, e.g. ('bill_rate','best').
-- The per-scenario probability weight is stored as the reserved driver
-- 'probability'. Outputs (revenue, break-even, expected value) are computed in
-- the query layer, never stored.

CREATE TABLE IF NOT EXISTS "app_forecast_assumption" (
  "id"         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"     uuid NOT NULL REFERENCES "app_org"("id"),
  "driver"     varchar(48) NOT NULL,
  "scenario"   varchar(8) NOT NULL,
  "value"      numeric(18,4) NOT NULL DEFAULT 0,
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "app_forecast_assumption_org_driver_scn_uq"
  ON "app_forecast_assumption" ("org_id", "driver", "scenario");
