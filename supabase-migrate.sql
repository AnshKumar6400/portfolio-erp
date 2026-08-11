-- ============================================================
-- RAPID CIRCUITRY ERP — Full migration for Supabase
-- Paste this entire file into: Supabase → SQL Editor → Run
-- ============================================================

-- ─── ENUMS ───────────────────────────────────────────────────
CREATE TYPE "public"."app_role" AS ENUM('ceo', 'accountant', 'pm', 'engineer', 'sales', 'vendor', 'client', 'ca');
CREATE TYPE "public"."app_approval_decision" AS ENUM('pending', 'approved', 'rejected');
CREATE TYPE "public"."app_bank_statement_status" AS ENUM('pending', 'reconciled', 'unmatched');
CREATE TYPE "public"."app_billing_mode" AS ENUM('fixed_fee', 'time_and_material', 'milestone');
CREATE TYPE "public"."app_bom_kind" AS ENUM('EBOM', 'MBOM');
CREATE TYPE "public"."app_business_unit" AS ENUM('DESIGN', 'EMS', 'CONSULTING');
CREATE TYPE "public"."app_dr_cr" AS ENUM('DR', 'CR');
CREATE TYPE "public"."app_erp_entity_kind" AS ENUM('customer', 'supplier', 'item', 'organization', 'contact');
CREATE TYPE "public"."app_erp_sync_status" AS ENUM('pending', 'syncing', 'synced', 'failed');
CREATE TYPE "public"."app_item_type" AS ENUM('product', 'service');
CREATE TYPE "public"."app_notification_channel" AS ENUM('push', 'email', 'wa', 'sms');
CREATE TYPE "public"."app_pos_kind" AS ENUM('intra_state', 'inter_state', 'export_with_lut', 'export_with_igst', 'sez');
CREATE TYPE "public"."app_po_status" AS ENUM('draft', 'sent', 'approved', 'partially_received', 'received', 'cancelled');
CREATE TYPE "public"."app_project_status" AS ENUM('draft', 'active', 'on_hold', 'completed', 'cancelled');
CREATE TYPE "public"."app_project_type" AS ENUM('design', 'ems', 'consulting');
CREATE TYPE "public"."app_sales_doc_status" AS ENUM('draft', 'sent', 'accepted', 'rejected', 'expired', 'advance_received', 'submitted', 'cancelled');
CREATE TYPE "public"."app_sales_doc_type" AS ENUM('quotation', 'proforma', 'tax_invoice', 'credit_note', 'debit_note');
CREATE TYPE "public"."app_tds_section" AS ENUM('194C', '194J', '194Q', '194I', '194H', '194O', 'none');
CREATE TYPE "public"."app_vendor_bill_status" AS ENUM('draft', 'submitted', 'paid', 'partially_paid', 'overdue', 'cancelled');
CREATE TYPE "public"."app_payment_mode" AS ENUM('bank_transfer', 'cheque', 'upi', 'cash');
CREATE TYPE "public"."app_stock_movement_kind" AS ENUM('purchase', 'sale', 'adjustment', 'opening', 'build_consume');

-- ─── AUTH TABLES (NextAuth) ───────────────────────────────────
CREATE TABLE "user" (
    "id" text PRIMARY KEY NOT NULL,
    "name" text,
    "email" text NOT NULL,
    "emailVerified" timestamp,
    "image" text,
    "role" "app_role" DEFAULT 'engineer' NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "org_id" uuid,
    "created_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "user_email_unique" UNIQUE("email")
);

CREATE TABLE "account" (
    "userId" text NOT NULL,
    "type" text NOT NULL,
    "provider" text NOT NULL,
    "providerAccountId" text NOT NULL,
    "refresh_token" text,
    "access_token" text,
    "expires_at" integer,
    "token_type" text,
    "scope" text,
    "id_token" text,
    "session_state" text,
    CONSTRAINT "account_provider_providerAccountId_pk" PRIMARY KEY("provider","providerAccountId")
);

CREATE TABLE "session" (
    "sessionToken" text PRIMARY KEY NOT NULL,
    "userId" text NOT NULL,
    "expires" timestamp NOT NULL
);

CREATE TABLE "verificationToken" (
    "identifier" text NOT NULL,
    "token" text NOT NULL,
    "expires" timestamp NOT NULL,
    CONSTRAINT "verificationToken_identifier_token_pk" PRIMARY KEY("identifier","token")
);

-- ─── CORE TABLES ─────────────────────────────────────────────
CREATE TABLE "app_org" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "legal_name" varchar(255) NOT NULL,
    "trade_name" varchar(255),
    "cin" varchar(32),
    "pan" varchar(16),
    "gstin" varchar(16),
    "config" jsonb NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "app_org_config_override" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "patch" jsonb NOT NULL,
    "changed_by" text,
    "changed_at" timestamp DEFAULT now() NOT NULL,
    "reason" text
);

CREATE TABLE "app_otp_token" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "email" varchar(255) NOT NULL,
    "code_hash" text NOT NULL,
    "expires_at" timestamp NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "consumed_at" timestamp,
    "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "app_audit_log" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid,
    "user_id" text,
    "action" varchar(128) NOT NULL,
    "entity_type" varchar(64),
    "entity_id" varchar(128),
    "metadata" jsonb,
    "before_json" jsonb,
    "after_json" jsonb,
    "ip" varchar(64),
    "user_agent" text,
    "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "app_notification" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "user_id" text NOT NULL,
    "channel" "app_notification_channel" NOT NULL,
    "payload" jsonb NOT NULL,
    "sent_at" timestamp,
    "read_at" timestamp,
    "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "app_push_subscription" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "user_id" text NOT NULL,
    "endpoint" text NOT NULL,
    "p256dh" text NOT NULL,
    "auth_key" text NOT NULL,
    "user_agent" text,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "last_used_at" timestamp,
    CONSTRAINT "app_push_subscription_endpoint_unique" UNIQUE("endpoint")
);

-- ─── ORGANIZATION & CONTACT ───────────────────────────────────
CREATE TABLE "app_organization" (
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
);

CREATE TABLE "app_contact" (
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
);

-- ─── ITEMS ────────────────────────────────────────────────────
CREATE TABLE "app_item" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "code" varchar(64) NOT NULL,
    "name" text NOT NULL,
    "type" "app_item_type" NOT NULL,
    "hsn_sac" varchar(16) NOT NULL,
    "default_rate" numeric(14, 2) DEFAULT '0' NOT NULL,
    "gst_rate" numeric(5, 2) DEFAULT '18' NOT NULL,
    "business_unit" "app_business_unit" NOT NULL,
    "description" text,
    "normalized_name" varchar(255),
    "mpn_refs" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "is_active" boolean DEFAULT true NOT NULL,
    "erp_external_id" varchar(64),
    "created_by" text,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "app_item_code_unique" UNIQUE("code")
);

CREATE UNIQUE INDEX "app_item_org_normalized_name_uq"
    ON "app_item" ("org_id", "normalized_name")
    WHERE "normalized_name" IS NOT NULL;

-- ─── PROJECTS ─────────────────────────────────────────────────
CREATE TABLE "app_project" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "code" varchar(32) NOT NULL,
    "name" varchar(255) NOT NULL,
    "customer_ref" varchar(255),
    "type" "app_project_type" NOT NULL,
    "status" "app_project_status" DEFAULT 'draft' NOT NULL,
    "billing_mode" "app_billing_mode" NOT NULL,
    "currency" varchar(3) DEFAULT 'INR' NOT NULL,
    "owner_user_id" text,
    "start_date" timestamp,
    "end_date" timestamp,
    "metadata" jsonb,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "app_project_code_unique" UNIQUE("code")
);

CREATE TABLE "app_project_milestone" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "project_id" uuid NOT NULL,
    "name" varchar(255) NOT NULL,
    "due_date" timestamp,
    "billing_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "status" varchar(32) DEFAULT 'planned' NOT NULL,
    "completed_at" timestamp,
    "invoice_ref" varchar(64),
    "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "app_bom_version" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "project_id" uuid NOT NULL,
    "version" varchar(32) NOT NULL,
    "kind" "app_bom_kind" NOT NULL,
    "revision" integer DEFAULT 1 NOT NULL,
    "parent_version_id" uuid,
    "created_by" text,
    "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "app_bom_line" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "version_id" uuid NOT NULL,
    "ref_des" varchar(64),
    "mpn" varchar(128),
    "manufacturer" varchar(128),
    "description" text,
    "qty" numeric(12, 4) NOT NULL,
    "unit_cost" numeric(14, 4),
    "currency" varchar(3) DEFAULT 'INR',
    "alternates" jsonb,
    "hsn_sac" varchar(16)
);

-- ─── APPROVALS ────────────────────────────────────────────────
CREATE TABLE "app_approval" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "entity_type" varchar(64) NOT NULL,
    "entity_id" varchar(128) NOT NULL,
    "amount" numeric(14, 2),
    "requested_by" text NOT NULL,
    "approver_id" text,
    "decision" "app_approval_decision" DEFAULT 'pending' NOT NULL,
    "decided_at" timestamp,
    "reason" text,
    "created_at" timestamp DEFAULT now() NOT NULL
);

-- ─── DOCUMENT SEQUENCE ────────────────────────────────────────
CREATE TABLE "app_document_sequence" (
    "org_id" uuid NOT NULL,
    "doc_type" varchar(20) NOT NULL,
    "fy" varchar(7) NOT NULL,
    "prefix" varchar(10) NOT NULL,
    "next_seq" integer DEFAULT 1 NOT NULL,
    "padding" integer DEFAULT 4 NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "app_document_sequence_org_id_doc_type_fy_pk" PRIMARY KEY("org_id","doc_type","fy")
);

-- ─── SALES ────────────────────────────────────────────────────
CREATE TABLE "app_sales_doc" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "type" "app_sales_doc_type" NOT NULL,
    "doc_number" varchar(32) NOT NULL,
    "fy" varchar(7) NOT NULL,
    "organization_id" uuid,
    "contact_id" uuid,
    "customer_snapshot" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "doc_date" timestamp DEFAULT now() NOT NULL,
    "valid_until" timestamp,
    "place_of_supply_state_code" varchar(4) NOT NULL,
    "place_of_supply_kind" "app_pos_kind" NOT NULL,
    "subtotal" numeric(14, 2) DEFAULT '0' NOT NULL,
    "cgst" numeric(14, 2) DEFAULT '0' NOT NULL,
    "sgst" numeric(14, 2) DEFAULT '0' NOT NULL,
    "igst" numeric(14, 2) DEFAULT '0' NOT NULL,
    "total" numeric(14, 2) DEFAULT '0' NOT NULL,
    "amount_in_words" text,
    "status" "app_sales_doc_status" DEFAULT 'draft' NOT NULL,
    "notes" text,
    "irn" varchar(64),
    "ack_number" varchar(32),
    "ack_date" timestamp,
    "signed_qr_payload" text,
    "irn_pending" boolean DEFAULT false NOT NULL,
    "irn_retry_count" integer DEFAULT 0 NOT NULL,
    "irn_next_retry_at" timestamp,
    "irn_last_error" text,
    "parent_doc_id" uuid,
    "erp_external_id" varchar(64),
    "created_by" text,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "app_sales_doc_line" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "doc_id" uuid NOT NULL,
    "item_id" uuid,
    "item_code" varchar(64),
    "description" text NOT NULL,
    "hsn_sac" varchar(16) NOT NULL,
    "qty" numeric(12, 3) NOT NULL,
    "unit_rate" numeric(14, 2) NOT NULL,
    "taxable_value" numeric(14, 2) NOT NULL,
    "gst_rate" numeric(5, 2) NOT NULL,
    "cgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "sgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "igst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "line_total" numeric(14, 2) NOT NULL,
    "position" integer DEFAULT 1 NOT NULL
);

-- ─── PROCUREMENT ──────────────────────────────────────────────
CREATE TABLE "app_purchase_order" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "doc_number" varchar(32) NOT NULL,
    "fy" varchar(7) NOT NULL,
    "organization_id" uuid,
    "contact_id" uuid,
    "supplier_snapshot" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "doc_date" timestamp DEFAULT now() NOT NULL,
    "expected_delivery_date" timestamp,
    "subtotal" numeric(14, 2) DEFAULT '0' NOT NULL,
    "cgst" numeric(14, 2) DEFAULT '0' NOT NULL,
    "sgst" numeric(14, 2) DEFAULT '0' NOT NULL,
    "igst" numeric(14, 2) DEFAULT '0' NOT NULL,
    "total" numeric(14, 2) DEFAULT '0' NOT NULL,
    "status" "app_po_status" DEFAULT 'draft' NOT NULL,
    "notes" text,
    "approval_id" uuid,
    "created_by" text,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "app_purchase_order_line" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "po_id" uuid NOT NULL,
    "item_id" uuid,
    "description" text NOT NULL,
    "hsn_sac" varchar(16) NOT NULL,
    "qty" numeric(12, 3) NOT NULL,
    "unit_rate" numeric(14, 2) NOT NULL,
    "taxable_value" numeric(14, 2) NOT NULL,
    "gst_rate" numeric(5, 2) NOT NULL,
    "cgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "sgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "igst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "line_total" numeric(14, 2) NOT NULL,
    "position" integer DEFAULT 1 NOT NULL
);

CREATE TABLE "app_vendor_bill" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "bill_number" varchar(64) NOT NULL,
    "organization_id" uuid,
    "contact_id" uuid,
    "supplier_snapshot" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "bill_date" timestamp NOT NULL,
    "due_date" timestamp NOT NULL,
    "po_id" uuid,
    "subtotal" numeric(14, 2) DEFAULT '0' NOT NULL,
    "cgst" numeric(14, 2) DEFAULT '0' NOT NULL,
    "sgst" numeric(14, 2) DEFAULT '0' NOT NULL,
    "igst" numeric(14, 2) DEFAULT '0' NOT NULL,
    "tds_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "total" numeric(14, 2) DEFAULT '0' NOT NULL,
    "paid_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "status" "app_vendor_bill_status" DEFAULT 'draft' NOT NULL,
    "gstr2b_matched" boolean DEFAULT false NOT NULL,
    "attachment_path" varchar(255),
    "notes" text,
    "created_by" text,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "app_vendor_bill_line" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "bill_id" uuid NOT NULL,
    "description" text NOT NULL,
    "hsn_sac" varchar(16) NOT NULL,
    "qty" numeric(12, 3) NOT NULL,
    "unit_rate" numeric(14, 2) NOT NULL,
    "taxable_value" numeric(14, 2) NOT NULL,
    "gst_rate" numeric(5, 2) NOT NULL,
    "cgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "sgst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "igst_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "line_total" numeric(14, 2) NOT NULL,
    "position" integer DEFAULT 1 NOT NULL
);

-- ─── PAYMENTS ─────────────────────────────────────────────────
CREATE TABLE "app_payment" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "payment_date" date NOT NULL,
    "payment_mode" "app_payment_mode" NOT NULL,
    "reference_number" varchar(64),
    "vendor_bill_id" uuid,
    "organization_id" uuid,
    "gross_amount" numeric(14,2) NOT NULL,
    "tds_section" "app_tds_section" NOT NULL DEFAULT 'none',
    "tds_rate" numeric(5,2) NOT NULL DEFAULT 0,
    "tds_amount" numeric(14,2) NOT NULL DEFAULT 0,
    "net_amount" numeric(14,2) NOT NULL,
    "notes" text,
    "created_by" text,
    "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE "app_customer_payment" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "payment_date" date NOT NULL,
    "organization_id" uuid,
    "sales_doc_id" uuid,
    "razorpay_payment_id" varchar(64),
    "razorpay_order_id" varchar(64),
    "amount" numeric(14,2) NOT NULL,
    "currency" varchar(3) NOT NULL DEFAULT 'INR',
    "payment_method" varchar(64),
    "notes" text,
    "created_at" timestamp NOT NULL DEFAULT now()
);

-- ─── INVENTORY ────────────────────────────────────────────────
CREATE TABLE "app_stock_movement" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "item_id" uuid NOT NULL,
    "qty" numeric(14,3) NOT NULL,
    "kind" "app_stock_movement_kind" NOT NULL,
    "unit_cost" numeric(14,2),
    "ref_type" varchar(32),
    "ref_id" uuid,
    "note" text,
    "created_by" text,
    "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX "app_stock_movement_org_item_idx" ON "app_stock_movement" ("org_id", "item_id");

-- ─── BANKING ──────────────────────────────────────────────────
CREATE TABLE "app_bank_statement" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "account_name" varchar(128) NOT NULL,
    "statement_date" timestamp NOT NULL,
    "opening_balance" numeric(14, 2) DEFAULT '0' NOT NULL,
    "closing_balance" numeric(14, 2) DEFAULT '0' NOT NULL,
    "uploaded_by" text,
    "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "app_bank_statement_line" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "statement_id" uuid NOT NULL,
    "txn_date" timestamp NOT NULL,
    "description" text NOT NULL,
    "debit_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "credit_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
    "balance" numeric(14, 2) DEFAULT '0' NOT NULL,
    "status" "app_bank_statement_status" DEFAULT 'pending' NOT NULL,
    "ledger_entry_ref" varchar(128),
    "position" integer DEFAULT 1 NOT NULL
);

-- ─── TIMEKEEPING & EXPENSES ───────────────────────────────────
CREATE TABLE "app_time_entry" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "user_id" text NOT NULL,
    "project_id" uuid NOT NULL,
    "activity" varchar(64) NOT NULL,
    "hours" numeric(6, 2) NOT NULL,
    "date" timestamp NOT NULL,
    "billable" boolean DEFAULT true NOT NULL,
    "notes" text,
    "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "app_expense" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "user_id" text NOT NULL,
    "project_id" uuid,
    "amount" numeric(14, 2) NOT NULL,
    "currency" varchar(3) DEFAULT 'INR' NOT NULL,
    "receipt_url" text,
    "description" text,
    "status" varchar(32) DEFAULT 'submitted' NOT NULL,
    "reimbursable" boolean DEFAULT true NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
);

-- ─── TASKS ────────────────────────────────────────────────────
CREATE TABLE "app_task" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "organization_id" uuid NOT NULL,
    "title" varchar(255) NOT NULL,
    "description" text,
    "status" varchar(32) NOT NULL DEFAULT 'open',
    "completion_note" text,
    "attachments" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "completed_by" text,
    "completed_at" timestamp,
    "approval_id" uuid,
    "created_by" text,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX "app_task_org_organization_idx" ON "app_task" ("org_id", "organization_id");
CREATE INDEX "app_task_status_idx" ON "app_task" ("status");

-- ─── MISC ─────────────────────────────────────────────────────
CREATE TABLE "app_erp_sync_queue" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "entity_kind" "app_erp_entity_kind" NOT NULL,
    "entity_id" uuid NOT NULL,
    "payload" jsonb NOT NULL,
    "status" "app_erp_sync_status" DEFAULT 'pending' NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "last_error" text,
    "synced_external_id" varchar(64),
    "enqueued_at" timestamp DEFAULT now() NOT NULL,
    "synced_at" timestamp
);

CREATE TABLE "app_opening_balance" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "org_id" uuid NOT NULL,
    "fy" varchar(16) NOT NULL,
    "account_code" varchar(64) NOT NULL,
    "account_name" varchar(255) NOT NULL,
    "dr_cr" "app_dr_cr" NOT NULL,
    "amount" numeric(14, 2) NOT NULL,
    "source" varchar(64),
    "created_at" timestamp DEFAULT now() NOT NULL
);

-- ─── FOREIGN KEYS ─────────────────────────────────────────────
ALTER TABLE "user" ADD CONSTRAINT "user_org_id_app_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id") ON DELETE SET NULL;
ALTER TABLE "account" ADD CONSTRAINT "account_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE;
ALTER TABLE "session" ADD CONSTRAINT "session_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE;
ALTER TABLE "app_org_config_override" ADD CONSTRAINT "app_org_config_override_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id") ON DELETE CASCADE;
ALTER TABLE "app_audit_log" ADD CONSTRAINT "app_audit_log_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_audit_log" ADD CONSTRAINT "app_audit_log_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "user"("id");
ALTER TABLE "app_notification" ADD CONSTRAINT "app_notification_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;
ALTER TABLE "app_push_subscription" ADD CONSTRAINT "app_push_subscription_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;
ALTER TABLE "app_organization" ADD CONSTRAINT "app_organization_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_contact" ADD CONSTRAINT "app_contact_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_contact" ADD CONSTRAINT "app_contact_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app_organization"("id") ON DELETE CASCADE;
ALTER TABLE "app_item" ADD CONSTRAINT "app_item_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_item" ADD CONSTRAINT "app_item_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "user"("id");
ALTER TABLE "app_project" ADD CONSTRAINT "app_project_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_project" ADD CONSTRAINT "app_project_owner_fk" FOREIGN KEY ("owner_user_id") REFERENCES "user"("id");
ALTER TABLE "app_project_milestone" ADD CONSTRAINT "app_project_milestone_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "app_project"("id") ON DELETE CASCADE;
ALTER TABLE "app_bom_version" ADD CONSTRAINT "app_bom_version_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "app_project"("id") ON DELETE CASCADE;
ALTER TABLE "app_bom_line" ADD CONSTRAINT "app_bom_line_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "app_bom_version"("id") ON DELETE CASCADE;
ALTER TABLE "app_approval" ADD CONSTRAINT "app_approval_requested_by_fk" FOREIGN KEY ("requested_by") REFERENCES "user"("id");
ALTER TABLE "app_document_sequence" ADD CONSTRAINT "app_document_sequence_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_sales_doc" ADD CONSTRAINT "app_sales_doc_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_sales_doc" ADD CONSTRAINT "app_sales_doc_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app_organization"("id");
ALTER TABLE "app_sales_doc" ADD CONSTRAINT "app_sales_doc_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "app_contact"("id");
ALTER TABLE "app_sales_doc" ADD CONSTRAINT "app_sales_doc_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "user"("id");
ALTER TABLE "app_sales_doc_line" ADD CONSTRAINT "app_sales_doc_line_doc_id_fk" FOREIGN KEY ("doc_id") REFERENCES "app_sales_doc"("id") ON DELETE CASCADE;
ALTER TABLE "app_sales_doc_line" ADD CONSTRAINT "app_sales_doc_line_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "app_item"("id");
ALTER TABLE "app_purchase_order" ADD CONSTRAINT "app_purchase_order_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_purchase_order" ADD CONSTRAINT "app_purchase_order_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app_organization"("id");
ALTER TABLE "app_purchase_order" ADD CONSTRAINT "app_purchase_order_approval_id_fk" FOREIGN KEY ("approval_id") REFERENCES "app_approval"("id");
ALTER TABLE "app_purchase_order" ADD CONSTRAINT "app_purchase_order_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "user"("id");
ALTER TABLE "app_purchase_order_line" ADD CONSTRAINT "app_purchase_order_line_po_id_fk" FOREIGN KEY ("po_id") REFERENCES "app_purchase_order"("id") ON DELETE CASCADE;
ALTER TABLE "app_purchase_order_line" ADD CONSTRAINT "app_purchase_order_line_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "app_item"("id");
ALTER TABLE "app_vendor_bill" ADD CONSTRAINT "app_vendor_bill_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_vendor_bill" ADD CONSTRAINT "app_vendor_bill_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app_organization"("id");
ALTER TABLE "app_vendor_bill" ADD CONSTRAINT "app_vendor_bill_po_id_fk" FOREIGN KEY ("po_id") REFERENCES "app_purchase_order"("id");
ALTER TABLE "app_vendor_bill" ADD CONSTRAINT "app_vendor_bill_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "user"("id");
ALTER TABLE "app_vendor_bill_line" ADD CONSTRAINT "app_vendor_bill_line_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "app_vendor_bill"("id") ON DELETE CASCADE;
ALTER TABLE "app_payment" ADD CONSTRAINT "app_payment_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_payment" ADD CONSTRAINT "app_payment_vendor_bill_id_fk" FOREIGN KEY ("vendor_bill_id") REFERENCES "app_vendor_bill"("id");
ALTER TABLE "app_payment" ADD CONSTRAINT "app_payment_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app_organization"("id");
ALTER TABLE "app_payment" ADD CONSTRAINT "app_payment_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "user"("id");
ALTER TABLE "app_customer_payment" ADD CONSTRAINT "app_customer_payment_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_customer_payment" ADD CONSTRAINT "app_customer_payment_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app_organization"("id");
ALTER TABLE "app_customer_payment" ADD CONSTRAINT "app_customer_payment_sales_doc_id_fk" FOREIGN KEY ("sales_doc_id") REFERENCES "app_sales_doc"("id");
ALTER TABLE "app_stock_movement" ADD CONSTRAINT "app_stock_movement_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_stock_movement" ADD CONSTRAINT "app_stock_movement_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "app_item"("id");
ALTER TABLE "app_stock_movement" ADD CONSTRAINT "app_stock_movement_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "user"("id");
ALTER TABLE "app_bank_statement" ADD CONSTRAINT "app_bank_statement_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_bank_statement_line" ADD CONSTRAINT "app_bank_statement_line_statement_id_fk" FOREIGN KEY ("statement_id") REFERENCES "app_bank_statement"("id") ON DELETE CASCADE;
ALTER TABLE "app_time_entry" ADD CONSTRAINT "app_time_entry_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "user"("id");
ALTER TABLE "app_time_entry" ADD CONSTRAINT "app_time_entry_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "app_project"("id");
ALTER TABLE "app_expense" ADD CONSTRAINT "app_expense_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "user"("id");
ALTER TABLE "app_expense" ADD CONSTRAINT "app_expense_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "app_project"("id");
ALTER TABLE "app_task" ADD CONSTRAINT "app_task_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "app_org"("id");
ALTER TABLE "app_task" ADD CONSTRAINT "app_task_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app_organization"("id");
ALTER TABLE "app_task" ADD CONSTRAINT "app_task_approval_id_fk" FOREIGN KEY ("approval_id") REFERENCES "app_approval"("id");
ALTER TABLE "app_task" ADD CONSTRAINT "app_task_completed_by_fk" FOREIGN KEY ("completed_by") REFERENCES "user"("id");
ALTER TABLE "app_task" ADD CONSTRAINT "app_task_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "user"("id");

-- ─── SEED: Org + CEO user ─────────────────────────────────────
INSERT INTO "app_org" ("id", "legal_name", "trade_name", "config")
VALUES (
    '4f62ee3f-3726-4392-bb05-f2c40a4871b8',
    'Rapid Circuitry Private Limited',
    'Rapid Circuitry',
    '{}'::jsonb
) ON CONFLICT ("id") DO NOTHING;

INSERT INTO "user" ("id", "name", "email", "emailVerified", "role", "is_active", "org_id")
VALUES (
    gen_random_uuid()::text,
    'Aditya (CEO)',
    'anshkumar6400@gmail.com',
    now(),
    'ceo',
    true,
    '4f62ee3f-3726-4392-bb05-f2c40a4871b8'
) ON CONFLICT ("email") DO UPDATE
    SET role = 'ceo', is_active = true, org_id = '4f62ee3f-3726-4392-bb05-f2c40a4871b8';
