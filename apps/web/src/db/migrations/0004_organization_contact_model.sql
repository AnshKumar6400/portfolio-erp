-- Organization/Contact model.
-- app_organization becomes the legal/billable entity (customer and/or supplier);
-- app_contact holds people. app_customer/app_supplier are dropped and every
-- document repoints to organization_id (+ contact_id). Pre-launch — no data
-- migration. Runs after 0000–0003 (where app_customer/app_supplier + the
-- document tables already exist).

ALTER TYPE "public"."app_erp_entity_kind" ADD VALUE IF NOT EXISTS 'organization';--> statement-breakpoint
ALTER TYPE "public"."app_erp_entity_kind" ADD VALUE IF NOT EXISTS 'contact';--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "app_organization" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"legal_name" varchar(255) NOT NULL,
	"trade_name" varchar(255),
	"gstin" varchar(16),
	"pan" varchar(16),
	"billing_address" jsonb NOT NULL,
	"shipping_address" jsonb,
	"place_of_supply_state_code" varchar(4),
	"is_customer" boolean DEFAULT false NOT NULL,
	"is_supplier" boolean DEFAULT false NOT NULL,
	"credit_limit" numeric(14, 2) DEFAULT '0' NOT NULL,
	"payment_terms_days" integer DEFAULT 30 NOT NULL,
	"msme" boolean DEFAULT false NOT NULL,
	"udyam_registration" varchar(32),
	"default_tds_section" "app_tds_section" DEFAULT 'none' NOT NULL,
	"supplier_payment_terms_days" integer DEFAULT 45 NOT NULL,
	"bank_account_name" varchar(255),
	"bank_account_number" varchar(32),
	"bank_ifsc" varchar(16),
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"erp_external_id" varchar(64),
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "app_contact" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"email" varchar(255),
	"phone" varchar(32),
	"designation" varchar(128),
	"is_primary" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

ALTER TABLE "app_organization" ADD CONSTRAINT "app_organization_org_id_app_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."app_org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_organization" ADD CONSTRAINT "app_organization_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_contact" ADD CONSTRAINT "app_contact_org_id_app_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."app_org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_contact" ADD CONSTRAINT "app_contact_organization_id_app_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."app_organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_contact" ADD CONSTRAINT "app_contact_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- app_sales_doc: customer_id -> organization_id + contact_id; drop pdf_blob_url
ALTER TABLE "app_sales_doc" ADD COLUMN "organization_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "app_sales_doc" ADD COLUMN "contact_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "app_sales_doc" DROP COLUMN IF EXISTS "customer_id";--> statement-breakpoint
ALTER TABLE "app_sales_doc" DROP COLUMN IF EXISTS "pdf_blob_url";--> statement-breakpoint
ALTER TABLE "app_sales_doc" ADD CONSTRAINT "app_sales_doc_organization_id_app_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."app_organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_sales_doc" ADD CONSTRAINT "app_sales_doc_contact_id_app_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."app_contact"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- app_customer_payment: customer_id -> organization_id
ALTER TABLE "app_customer_payment" ADD COLUMN "organization_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "app_customer_payment" DROP COLUMN IF EXISTS "customer_id";--> statement-breakpoint
ALTER TABLE "app_customer_payment" ADD CONSTRAINT "app_customer_payment_organization_id_app_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."app_organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- app_purchase_order: supplier_id -> organization_id + contact_id
ALTER TABLE "app_purchase_order" ADD COLUMN "organization_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "app_purchase_order" ADD COLUMN "contact_id" uuid;--> statement-breakpoint
ALTER TABLE "app_purchase_order" DROP COLUMN IF EXISTS "supplier_id";--> statement-breakpoint
ALTER TABLE "app_purchase_order" ADD CONSTRAINT "app_purchase_order_organization_id_app_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."app_organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_purchase_order" ADD CONSTRAINT "app_purchase_order_contact_id_app_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."app_contact"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- app_vendor_bill: supplier_id -> organization_id + contact_id
ALTER TABLE "app_vendor_bill" ADD COLUMN "organization_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "app_vendor_bill" ADD COLUMN "contact_id" uuid;--> statement-breakpoint
ALTER TABLE "app_vendor_bill" DROP COLUMN IF EXISTS "supplier_id";--> statement-breakpoint
ALTER TABLE "app_vendor_bill" ADD CONSTRAINT "app_vendor_bill_organization_id_app_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."app_organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_vendor_bill" ADD CONSTRAINT "app_vendor_bill_contact_id_app_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."app_contact"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- app_payment: supplier_id -> organization_id (nullable)
ALTER TABLE "app_payment" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "app_payment" DROP COLUMN IF EXISTS "supplier_id";--> statement-breakpoint
ALTER TABLE "app_payment" ADD CONSTRAINT "app_payment_organization_id_app_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."app_organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- drop the old masters (pre-launch)
DROP TABLE IF EXISTS "app_customer" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "app_supplier" CASCADE;
