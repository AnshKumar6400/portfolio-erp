-- 0011_deliveries.sql
-- Delivery challan tracking: outbound (to customers) and inbound (from suppliers).
-- Idempotent: safe to run whether or not the objects already exist. This file was
-- historically applied out-of-band (it predates being added to the journal), so it
-- is journaled after 0014 with a guarded body — existing DBs no-op, fresh DBs create.

DO $$ BEGIN
 CREATE TYPE "app_delivery_direction" AS ENUM ('outbound', 'inbound');
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "app_delivery_status" AS ENUM ('draft', 'dispatched', 'delivered', 'cancelled');
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "app_delivery" (
  "id"                      uuid         PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id"                  uuid         NOT NULL REFERENCES "app_org"("id"),
  "doc_number"              varchar(50),
  "direction"               "app_delivery_direction" NOT NULL,
  "status"                  "app_delivery_status"    NOT NULL DEFAULT 'draft',
  "doc_date"                timestamp    NOT NULL,
  "ref_doc_type"            varchar(50)  NOT NULL,
  "ref_doc_id"              uuid         NOT NULL,
  "ref_doc_number"          varchar(50),
  "to_from_name"            varchar(255) NOT NULL,
  "to_from_address"         text,
  "vehicle_number"          varchar(50),
  "transporter_name"        varchar(255),
  "e_way_bill_number"       varchar(50),
  "notes"                   text,
  "delivered_at"            timestamp,
  "received_by"             varchar(255),
  "proof_attachment_path"   varchar(255),
  "challan_attachment_path" varchar(255),
  "created_by"              text         REFERENCES "user"("id"),
  "created_at"              timestamp    NOT NULL DEFAULT now(),
  "updated_at"              timestamp    NOT NULL DEFAULT now()
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "app_delivery_line" (
  "id"           uuid         PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "delivery_id"  uuid         NOT NULL REFERENCES "app_delivery"("id") ON DELETE CASCADE,
  "item_id"      uuid         REFERENCES "app_item"("id"),
  "description"  varchar(500) NOT NULL,
  "hsn_sac"      varchar(20)  NOT NULL,
  "qty"          numeric(12,3) NOT NULL,
  "unit"         varchar(20)  NOT NULL DEFAULT 'Nos',
  "rate"         numeric(12,2),
  "position"     integer      NOT NULL DEFAULT 1
);--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "app_delivery_org_direction_idx" ON "app_delivery" ("org_id", "direction");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "app_delivery_org_status_idx"    ON "app_delivery" ("org_id", "status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "app_delivery_ref_doc_idx"       ON "app_delivery" ("ref_doc_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "app_delivery_line_delivery_idx" ON "app_delivery_line" ("delivery_id");
