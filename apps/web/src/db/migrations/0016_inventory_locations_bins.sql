-- Inventory Phase 0 — locations + denormalized balance cache (Bin).
-- Strictly ADDITIVE and IDEMPOTENT: new types/tables + nullable columns, a
-- per-org seed of stock locations, a backfill of existing movements to the
-- MAIN store, and a rebuilt Bin cache from the ledger. The ledger
-- (app_stock_movement) remains the single source of truth. No app_* data is
-- destroyed and no Frappe tab* object is touched. Safe to re-run.

-- 1. Location kind enum (guarded — CREATE TYPE has no IF NOT EXISTS).
DO $$ BEGIN
  CREATE TYPE "app_warehouse_kind" AS ENUM ('store', 'virtual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Locations (hierarchical: physical "store" + non-physical "virtual").
CREATE TABLE IF NOT EXISTS "app_warehouse" (
  "id"         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"     uuid NOT NULL REFERENCES "app_org"("id"),
  "code"       varchar(64) NOT NULL,
  "name"       text NOT NULL,
  "kind"       "app_warehouse_kind" NOT NULL DEFAULT 'store',
  "parent_id"  uuid,
  "is_active"  boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "app_warehouse_org_code_uq" ON "app_warehouse" ("org_id", "code");

-- 3. Denormalized per-(item, location) balance cache. Rebuildable from ledger.
CREATE TABLE IF NOT EXISTS "app_stock_bin" (
  "id"             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"         uuid NOT NULL REFERENCES "app_org"("id"),
  "item_id"        uuid NOT NULL REFERENCES "app_item"("id"),
  "location_id"    uuid NOT NULL REFERENCES "app_warehouse"("id"),
  "on_hand"        numeric(14,3) NOT NULL DEFAULT 0,
  "reserved"       numeric(14,3) NOT NULL DEFAULT 0,
  "valuation_rate" numeric(14,4) NOT NULL DEFAULT 0,
  "stock_value"    numeric(14,2) NOT NULL DEFAULT 0,
  "updated_at"     timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "app_stock_bin_item_loc_uq" ON "app_stock_bin" ("org_id", "item_id", "location_id");

-- 4. Additive columns.
ALTER TABLE "app_stock_movement" ADD COLUMN IF NOT EXISTS "location_id" uuid REFERENCES "app_warehouse"("id");
ALTER TABLE "app_item" ADD COLUMN IF NOT EXISTS "uom" varchar(16) NOT NULL DEFAULT 'Nos';
ALTER TABLE "app_item" ADD COLUMN IF NOT EXISTS "valuation_method" varchar(16) NOT NULL DEFAULT 'moving_avg';

-- 5. Seed the MAIN store + virtual locations for every org.
INSERT INTO "app_warehouse" ("org_id", "code", "name", "kind")
SELECT o."id", v.code, v.name, v.kind::"app_warehouse_kind"
FROM "app_org" o
CROSS JOIN (VALUES
  ('MAIN',       'Main Store',              'store'),
  ('SUPPLIER',   'Suppliers (virtual)',     'virtual'),
  ('CUSTOMER',   'Customers (virtual)',     'virtual'),
  ('PRODUCTION', 'Production (virtual)',    'virtual'),
  ('LOSS',       'Inventory Loss (virtual)','virtual'),
  ('OPENING',    'Opening Balance (virtual)','virtual')
) AS v(code, name, kind)
ON CONFLICT ("org_id", "code") DO NOTHING;

-- 6. Backfill existing movements to each org's MAIN store. (Runs BEFORE the
--    append-only trigger is created, below.)
UPDATE "app_stock_movement" m
SET "location_id" = w."id"
FROM "app_warehouse" w
WHERE w."org_id" = m."org_id" AND w."code" = 'MAIN' AND m."location_id" IS NULL;

-- 7. Build the Bin cache from the ledger. valuation_rate seeded as the average
--    inbound cost (true running moving-average applies to new movements).
INSERT INTO "app_stock_bin" ("org_id", "item_id", "location_id", "on_hand", "valuation_rate", "stock_value")
SELECT
  m."org_id",
  m."item_id",
  m."location_id",
  SUM(m."qty") AS on_hand,
  COALESCE(
    SUM(CASE WHEN m."qty" > 0 THEN m."qty" * COALESCE(m."unit_cost", 0) ELSE 0 END)
      / NULLIF(SUM(CASE WHEN m."qty" > 0 THEN m."qty" ELSE 0 END), 0),
    0
  ) AS valuation_rate,
  0 AS stock_value
FROM "app_stock_movement" m
WHERE m."location_id" IS NOT NULL
GROUP BY m."org_id", m."item_id", m."location_id"
ON CONFLICT ("org_id", "item_id", "location_id") DO NOTHING;

UPDATE "app_stock_bin" SET "stock_value" = ROUND("on_hand" * "valuation_rate", 2);

-- 8. Enforce append-only on the ledger (created LAST, after the backfill UPDATE).
CREATE OR REPLACE FUNCTION "app_stock_movement_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'app_stock_movement is append-only; post a reversing movement instead of UPDATE/DELETE';
END;
$$;

DROP TRIGGER IF EXISTS "app_stock_movement_no_mutate" ON "app_stock_movement";
CREATE TRIGGER "app_stock_movement_no_mutate"
  BEFORE UPDATE OR DELETE ON "app_stock_movement"
  FOR EACH ROW EXECUTE FUNCTION "app_stock_movement_append_only"();
