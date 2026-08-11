-- apps/web/src/db/migrations/0026_hot_indexes.sql
-- ADDITIVE + IDEMPOTENT: CREATE INDEX IF NOT EXISTS only.

-- Sales docs: finance/GST FY aggregate (hits full table with type+status+fy filter)
CREATE INDEX IF NOT EXISTS idx_app_sales_doc_org_type_status_date
  ON app_sales_doc (org_id, type, status, doc_date);

-- Sales docs: portal customer page (all docs for one organization)
CREATE INDEX IF NOT EXISTS idx_app_sales_doc_organization
  ON app_sales_doc (organization_id);

-- Contacts: milestone notify + portal email-to-org lookup
CREATE INDEX IF NOT EXISTS idx_app_contact_org_active
  ON app_contact (org_id, organization_id, is_active);

-- Contacts: portal email lookup (contact by email + org_id)
CREATE INDEX IF NOT EXISTS idx_app_contact_email_org
  ON app_contact (email, org_id) WHERE is_active = true;

-- Notifications: user inbox query (ordered by created_at desc)
CREATE INDEX IF NOT EXISTS idx_app_notification_user_created
  ON app_notification (user_id, created_at DESC);

-- Vendor bills: finance query (status filter + date range)
CREATE INDEX IF NOT EXISTS idx_app_vendor_bill_org_status_date
  ON app_vendor_bill (org_id, status, bill_date);

-- Customer payments: portal payments tab (by organization)
CREATE INDEX IF NOT EXISTS idx_app_customer_payment_org
  ON app_customer_payment (organization_id);

-- Sales doc FY column (used in GST page fy= filter)
CREATE INDEX IF NOT EXISTS idx_app_sales_doc_org_fy
  ON app_sales_doc (org_id, fy, type, status);
