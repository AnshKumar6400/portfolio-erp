-- BOM Phase 1a — link a project's BOM lines to inventory items (app_item).
-- Strictly ADDITIVE + IDEMPOTENT. `item_id` is nullable so existing free-text
-- MPN lines stay valid; a line may reference a stocked item OR remain free-text.
-- No existing data changed, no Frappe tab* touched. Safe to re-run.

ALTER TABLE "app_bom_line" ADD COLUMN IF NOT EXISTS "item_id" uuid REFERENCES "app_item"("id");
ALTER TABLE "app_bom_line" ADD COLUMN IF NOT EXISTS "created_at" timestamp NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS "app_bom_line_item_idx" ON "app_bom_line" ("item_id");
CREATE INDEX IF NOT EXISTS "app_bom_line_version_idx" ON "app_bom_line" ("version_id");
