-- Security hardening: 0013 enabled RLS before several later migrations created
-- public tables. Re-run the coverage pass now so every existing public table is
-- closed to Supabase's anon/authenticated API roles. The application uses its
-- direct owner connection, which retains access without public RLS policies.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'RLS skip %: %', r.tablename, SQLERRM;
    END;
  END LOOP;
END $$;

-- These composite keys make tenant membership a database-enforced property for
-- direct cross-tenant references. Constraints below are NOT VALID so deployment
-- cannot fail on historical data; PostgreSQL still validates every new INSERT
-- and UPDATE. Validate them after repairing any legacy violations.
CREATE UNIQUE INDEX IF NOT EXISTS "app_organization_org_id_id_uq" ON "app_organization" ("org_id", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "app_contact_org_id_id_uq" ON "app_contact" ("org_id", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "app_project_org_id_id_uq" ON "app_project" ("org_id", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "app_sales_doc_org_id_id_uq" ON "app_sales_doc" ("org_id", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "app_purchase_order_org_id_id_uq" ON "app_purchase_order" ("org_id", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "app_vendor_bill_org_id_id_uq" ON "app_vendor_bill" ("org_id", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "app_item_org_id_id_uq" ON "app_item" ("org_id", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "app_warehouse_org_id_id_uq" ON "app_warehouse" ("org_id", "id");

DO $$ BEGIN
  ALTER TABLE "app_project" ADD CONSTRAINT "app_project_org_organization_tenant_fk"
    FOREIGN KEY ("org_id", "organization_id") REFERENCES "app_organization" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_contact" ADD CONSTRAINT "app_contact_org_organization_tenant_fk"
    FOREIGN KEY ("org_id", "organization_id") REFERENCES "app_organization" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_sales_doc" ADD CONSTRAINT "app_sales_doc_org_organization_tenant_fk"
    FOREIGN KEY ("org_id", "organization_id") REFERENCES "app_organization" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_sales_doc" ADD CONSTRAINT "app_sales_doc_org_contact_tenant_fk"
    FOREIGN KEY ("org_id", "contact_id") REFERENCES "app_contact" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_purchase_order" ADD CONSTRAINT "app_purchase_order_org_organization_tenant_fk"
    FOREIGN KEY ("org_id", "organization_id") REFERENCES "app_organization" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_purchase_order" ADD CONSTRAINT "app_purchase_order_org_contact_tenant_fk"
    FOREIGN KEY ("org_id", "contact_id") REFERENCES "app_contact" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_vendor_bill" ADD CONSTRAINT "app_vendor_bill_org_organization_tenant_fk"
    FOREIGN KEY ("org_id", "organization_id") REFERENCES "app_organization" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_vendor_bill" ADD CONSTRAINT "app_vendor_bill_org_contact_tenant_fk"
    FOREIGN KEY ("org_id", "contact_id") REFERENCES "app_contact" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_vendor_bill" ADD CONSTRAINT "app_vendor_bill_org_po_tenant_fk"
    FOREIGN KEY ("org_id", "po_id") REFERENCES "app_purchase_order" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_customer_payment" ADD CONSTRAINT "app_customer_payment_org_organization_tenant_fk"
    FOREIGN KEY ("org_id", "organization_id") REFERENCES "app_organization" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_customer_payment" ADD CONSTRAINT "app_customer_payment_org_sales_doc_tenant_fk"
    FOREIGN KEY ("org_id", "sales_doc_id") REFERENCES "app_sales_doc" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_payment" ADD CONSTRAINT "app_payment_org_organization_tenant_fk"
    FOREIGN KEY ("org_id", "organization_id") REFERENCES "app_organization" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_payment" ADD CONSTRAINT "app_payment_org_vendor_bill_tenant_fk"
    FOREIGN KEY ("org_id", "vendor_bill_id") REFERENCES "app_vendor_bill" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_stock_movement" ADD CONSTRAINT "app_stock_movement_org_item_tenant_fk"
    FOREIGN KEY ("org_id", "item_id") REFERENCES "app_item" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_stock_movement" ADD CONSTRAINT "app_stock_movement_org_location_tenant_fk"
    FOREIGN KEY ("org_id", "location_id") REFERENCES "app_warehouse" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_stock_bin" ADD CONSTRAINT "app_stock_bin_org_item_tenant_fk"
    FOREIGN KEY ("org_id", "item_id") REFERENCES "app_item" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_stock_bin" ADD CONSTRAINT "app_stock_bin_org_location_tenant_fk"
    FOREIGN KEY ("org_id", "location_id") REFERENCES "app_warehouse" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_stock_count" ADD CONSTRAINT "app_stock_count_org_location_tenant_fk"
    FOREIGN KEY ("org_id", "location_id") REFERENCES "app_warehouse" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_stock_reservation" ADD CONSTRAINT "app_stock_reservation_org_item_tenant_fk"
    FOREIGN KEY ("org_id", "item_id") REFERENCES "app_item" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_stock_reservation" ADD CONSTRAINT "app_stock_reservation_org_location_tenant_fk"
    FOREIGN KEY ("org_id", "location_id") REFERENCES "app_warehouse" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_stock_reservation" ADD CONSTRAINT "app_stock_reservation_org_project_tenant_fk"
    FOREIGN KEY ("org_id", "project_id") REFERENCES "app_project" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_task" ADD CONSTRAINT "app_task_org_organization_tenant_fk"
    FOREIGN KEY ("org_id", "organization_id") REFERENCES "app_organization" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_task" ADD CONSTRAINT "app_task_org_project_tenant_fk"
    FOREIGN KEY ("org_id", "project_id") REFERENCES "app_project" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_deliverable" ADD CONSTRAINT "app_deliverable_org_organization_tenant_fk"
    FOREIGN KEY ("org_id", "organization_id") REFERENCES "app_organization" ("org_id", "id") NOT VALID;
  ALTER TABLE "app_deliverable" ADD CONSTRAINT "app_deliverable_org_project_tenant_fk"
    FOREIGN KEY ("org_id", "project_id") REFERENCES "app_project" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "app_project_update" ADD CONSTRAINT "app_project_update_org_project_tenant_fk"
    FOREIGN KEY ("org_id", "project_id") REFERENCES "app_project" ("org_id", "id") NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Some child tables deliberately omit org_id. Validate their ownership through
-- the parent at write time so a UUID from another tenant cannot be attached.
CREATE OR REPLACE FUNCTION "app_assert_tenant_relationship"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE valid boolean;
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'app_sales_doc' THEN
      SELECT c.organization_id = NEW.organization_id INTO valid FROM app_contact c WHERE c.id = NEW.contact_id;
    WHEN 'app_purchase_order' THEN
      IF NEW.contact_id IS NULL THEN RETURN NEW; END IF;
      SELECT c.organization_id = NEW.organization_id INTO valid FROM app_contact c WHERE c.id = NEW.contact_id;
    WHEN 'app_vendor_bill' THEN
      IF NEW.contact_id IS NULL THEN RETURN NEW; END IF;
      SELECT c.organization_id = NEW.organization_id INTO valid FROM app_contact c WHERE c.id = NEW.contact_id;
    WHEN 'app_customer_payment' THEN
      IF NEW.sales_doc_id IS NULL THEN RETURN NEW; END IF;
      SELECT d.organization_id = NEW.organization_id INTO valid FROM app_sales_doc d WHERE d.id = NEW.sales_doc_id;
    WHEN 'app_payment' THEN
      IF NEW.vendor_bill_id IS NULL THEN RETURN NEW; END IF;
      SELECT b.organization_id = NEW.organization_id INTO valid FROM app_vendor_bill b WHERE b.id = NEW.vendor_bill_id;
    WHEN 'app_sales_doc_line' THEN
      IF NEW.item_id IS NULL THEN RETURN NEW; END IF;
      SELECT d.org_id = i.org_id INTO valid FROM app_sales_doc d JOIN app_item i ON i.id = NEW.item_id WHERE d.id = NEW.doc_id;
    WHEN 'app_purchase_order_line' THEN
      IF NEW.item_id IS NULL THEN RETURN NEW; END IF;
      SELECT p.org_id = i.org_id INTO valid FROM app_purchase_order p JOIN app_item i ON i.id = NEW.item_id WHERE p.id = NEW.po_id;
    WHEN 'app_stock_count_line' THEN
      SELECT c.org_id = i.org_id INTO valid FROM app_stock_count c JOIN app_item i ON i.id = NEW.item_id WHERE c.id = NEW.count_id;
    WHEN 'app_bom_line' THEN
      IF NEW.item_id IS NULL THEN RETURN NEW; END IF;
      SELECT p.org_id = i.org_id INTO valid
      FROM app_bom_version v JOIN app_project p ON p.id = v.project_id JOIN app_item i ON i.id = NEW.item_id
      WHERE v.id = NEW.version_id;
    WHEN 'app_stock_reservation' THEN
      IF NEW.bom_line_id IS NULL THEN RETURN NEW; END IF;
      SELECT p.org_id = NEW.org_id INTO valid
      FROM app_bom_line l JOIN app_bom_version v ON v.id = l.version_id JOIN app_project p ON p.id = v.project_id
      WHERE l.id = NEW.bom_line_id;
    WHEN 'app_task_dependency' THEN
      SELECT a.org_id = b.org_id INTO valid FROM app_task a JOIN app_task b ON b.id = NEW.depends_on_task_id WHERE a.id = NEW.task_id;
    WHEN 'app_deliverable' THEN
      IF NEW.milestone_id IS NULL THEN RETURN NEW; END IF;
      SELECT m.project_id = NEW.project_id INTO valid FROM app_project_milestone m WHERE m.id = NEW.milestone_id;
    WHEN 'app_project_update' THEN
      IF NEW.milestone_id IS NULL THEN RETURN NEW; END IF;
      SELECT m.project_id = NEW.project_id INTO valid FROM app_project_milestone m WHERE m.id = NEW.milestone_id;
    WHEN 'app_task' THEN
      IF NEW.project_id IS NOT NULL AND NEW.organization_id IS NOT NULL THEN
        SELECT p.organization_id = NEW.organization_id INTO valid FROM app_project p WHERE p.id = NEW.project_id;
        IF valid IS DISTINCT FROM true THEN
          RAISE EXCEPTION 'tenant relationship violation in %', TG_TABLE_NAME USING ERRCODE = '23503';
        END IF;
      END IF;
      IF NEW.milestone_id IS NOT NULL AND NEW.project_id IS NOT NULL THEN
        SELECT m.project_id = NEW.project_id INTO valid FROM app_project_milestone m WHERE m.id = NEW.milestone_id;
      ELSE
        RETURN NEW;
      END IF;
    ELSE RETURN NEW;
  END CASE;

  -- Optional relationships may be NULL. Required foreign keys are enforced by
  -- their own constraints; a non-NULL mismatched/unknown relation must fail.
  IF valid IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'tenant relationship violation in %', TG_TABLE_NAME USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'app_sales_doc', 'app_purchase_order', 'app_vendor_bill', 'app_customer_payment', 'app_payment',
    'app_sales_doc_line', 'app_purchase_order_line', 'app_stock_count_line', 'app_bom_line',
    'app_stock_reservation', 'app_task_dependency', 'app_deliverable', 'app_project_update', 'app_task'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'app_tenant_relationship_' || tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.app_assert_tenant_relationship()',
      'app_tenant_relationship_' || tbl, tbl
    );
  END LOOP;
END $$;
