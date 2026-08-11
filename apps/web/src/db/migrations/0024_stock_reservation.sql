-- Project Components / BOM — Phase 2: soft stock reservations for a project's
-- BOM lines. app_stock_bin.reserved is the Σ of active reservations per
-- (item, location), a rebuildable cache. Strictly ADDITIVE + IDEMPOTENT.

CREATE TABLE IF NOT EXISTS "app_stock_reservation" (
  "id"           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id"       uuid NOT NULL REFERENCES "app_org"("id"),
  "item_id"      uuid NOT NULL REFERENCES "app_item"("id"),
  "location_id"  uuid REFERENCES "app_warehouse"("id"),
  "project_id"   uuid REFERENCES "app_project"("id"),
  "bom_line_id"  uuid REFERENCES "app_bom_line"("id") ON DELETE CASCADE,
  "qty"          numeric(14,3) NOT NULL,
  "status"       varchar(16) NOT NULL DEFAULT 'active',
  "created_by"   text REFERENCES "user"("id"),
  "created_at"   timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "app_stock_reservation_item_status_idx"
  ON "app_stock_reservation" ("org_id", "item_id", "status");
CREATE INDEX IF NOT EXISTS "app_stock_reservation_bom_line_idx"
  ON "app_stock_reservation" ("bom_line_id");
