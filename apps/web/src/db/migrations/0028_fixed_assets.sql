-- Fixed Assets & Depreciation register. Tracks capitalised assets (plant,
-- test/lab equipment, computers, furniture, vehicles, software, building) and
-- computes Schedule II depreciation (WDV or SLM) in the query layer. Strictly
-- ADDITIVE + IDEMPOTENT: one new table, nothing existing changed. Safe to re-run.

CREATE TABLE IF NOT EXISTS "app_fixed_asset" (
  "id"                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"             uuid NOT NULL REFERENCES "app_org"("id"),
  "name"               varchar(255) NOT NULL,
  "category"           varchar(48) NOT NULL,
  "acquisition_date"   date NOT NULL,
  "cost"               numeric(14,2) NOT NULL,
  "salvage_value"      numeric(14,2) NOT NULL DEFAULT 0,
  "useful_life_years"  numeric(5,2) NOT NULL,
  -- 'wdv' (written-down value, declining) | 'slm' (straight-line)
  "method"             varchar(8) NOT NULL DEFAULT 'wdv',
  "disposed"           boolean NOT NULL DEFAULT false,
  "disposal_date"      date,
  "disposal_value"     numeric(14,2),
  "notes"              text,
  "created_at"         timestamp NOT NULL DEFAULT now(),
  "updated_at"         timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "app_fixed_asset_org_idx" ON "app_fixed_asset" ("org_id", "disposed");
