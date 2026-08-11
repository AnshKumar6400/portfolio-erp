-- Migration: inventory normalization + vendor-bill decouple
-- 1. app_item: add normalized_name + mpn_refs, drop mpn/manufacturer
ALTER TABLE "app_item" ADD COLUMN IF NOT EXISTS "normalized_name" varchar(255);
ALTER TABLE "app_item" ADD COLUMN IF NOT EXISTS "mpn_refs" jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "app_item" DROP COLUMN IF EXISTS "mpn";
ALTER TABLE "app_item" DROP COLUMN IF EXISTS "manufacturer";

-- Unique grouping key per org (partial: ignores NULLs on legacy rows)
CREATE UNIQUE INDEX IF NOT EXISTS "app_item_org_normalized_name_uq"
  ON "app_item" ("org_id", "normalized_name")
  WHERE "normalized_name" IS NOT NULL;

-- 2. app_vendor_bill_line: drop the inventory link
ALTER TABLE "app_vendor_bill_line" DROP COLUMN IF EXISTS "item_id";
