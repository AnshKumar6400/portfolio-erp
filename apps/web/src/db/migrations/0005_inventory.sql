-- Sprint 05 — Inventory: stock-movement ledger.
-- Purely additive; safe to apply at any time.
-- Run via: pnpm db:push  (or the node apply-runner on the server).

-- Create the enum idempotently
DO $$ BEGIN
  CREATE TYPE "public"."app_stock_movement_kind" AS ENUM (
    'purchase',
    'sale',
    'adjustment',
    'opening',
    'build_consume'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "app_stock_movement" (
  "id"          uuid          PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id"      uuid          NOT NULL,
  "item_id"     uuid          NOT NULL,
  "qty"         numeric(14,3) NOT NULL,
  "kind"        "app_stock_movement_kind" NOT NULL,
  "unit_cost"   numeric(14,2),
  "ref_type"    varchar(32),
  "ref_id"      uuid,
  "note"        text,
  "created_by"  text,
  "created_at"  timestamp     DEFAULT now() NOT NULL,
  CONSTRAINT "app_stock_movement_org_id_app_org_id_fk"
    FOREIGN KEY ("org_id")  REFERENCES "public"."app_org"("id")  ON DELETE no action ON UPDATE no action,
  CONSTRAINT "app_stock_movement_item_id_app_item_id_fk"
    FOREIGN KEY ("item_id") REFERENCES "public"."app_item"("id") ON DELETE no action ON UPDATE no action,
  CONSTRAINT "app_stock_movement_created_by_user_id_fk"
    FOREIGN KEY ("created_by") REFERENCES "public"."user"("id")  ON DELETE no action ON UPDATE no action
);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "app_stock_movement_org_item_idx"
  ON "app_stock_movement" ("org_id", "item_id");--> statement-breakpoint
