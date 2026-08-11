-- Sprint 04: app_payment table with TDS support

DO $$ BEGIN
  CREATE TYPE app_payment_mode AS ENUM ('bank_transfer', 'cheque', 'upi', 'cash');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "app_payment" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "app_org"("id"),
  "payment_date" date NOT NULL,
  "payment_mode" "app_payment_mode" NOT NULL,
  "reference_number" varchar(64),
  "vendor_bill_id" uuid REFERENCES "app_vendor_bill"("id"),
  "supplier_id" uuid REFERENCES "app_supplier"("id"),
  "gross_amount" numeric(14,2) NOT NULL,
  "tds_section" "app_tds_section" NOT NULL DEFAULT 'none',
  "tds_rate" numeric(5,2) NOT NULL DEFAULT 0,
  "tds_amount" numeric(14,2) NOT NULL DEFAULT 0,
  "net_amount" numeric(14,2) NOT NULL,
  "notes" text,
  "created_by" text REFERENCES "user"("id"),
  "created_at" timestamp NOT NULL DEFAULT now()
);
