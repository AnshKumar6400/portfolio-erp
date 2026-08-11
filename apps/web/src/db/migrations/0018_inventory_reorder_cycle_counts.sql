-- Inventory Phase 1 — reorder points (slice 4) + cycle counts / stock-take (slice 5).
-- Strictly ADDITIVE + IDEMPOTENT: nullable columns on app_item + two new tables.
-- No existing data changed, no Frappe tab* touched. Safe to re-run.

-- Slice 4 — reorder thresholds on the item master (nullable = not tracked).
ALTER TABLE "app_item" ADD COLUMN IF NOT EXISTS "reorder_point" numeric(14,3);
ALTER TABLE "app_item" ADD COLUMN IF NOT EXISTS "reorder_qty"   numeric(14,3);

-- Slice 5 — cycle count header (scoped to a location) + lines.
CREATE TABLE IF NOT EXISTS "app_stock_count" (
  "id"          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"      uuid NOT NULL REFERENCES "app_org"("id"),
  "location_id" uuid NOT NULL REFERENCES "app_warehouse"("id"),
  "status"      varchar(16) NOT NULL DEFAULT 'counting',
  "note"        text,
  "counted_by"  text REFERENCES "user"("id"),
  "counted_at"  timestamp,
  "created_by"  text REFERENCES "user"("id"),
  "created_at"  timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "app_stock_count_org_loc_idx" ON "app_stock_count" ("org_id", "location_id");

CREATE TABLE IF NOT EXISTS "app_stock_count_line" (
  "id"          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "count_id"    uuid NOT NULL REFERENCES "app_stock_count"("id") ON DELETE CASCADE,
  "item_id"     uuid NOT NULL REFERENCES "app_item"("id"),
  "system_qty"  numeric(14,3) NOT NULL DEFAULT 0,
  "counted_qty" numeric(14,3),
  "variance"    numeric(14,3)
);
CREATE INDEX IF NOT EXISTS "app_stock_count_line_count_idx" ON "app_stock_count_line" ("count_id");
