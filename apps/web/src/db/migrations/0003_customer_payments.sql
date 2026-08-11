-- Customer payments received via Razorpay (or other online gateways)
CREATE TABLE IF NOT EXISTS "app_customer_payment" (
  "id"                    uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id"                uuid NOT NULL REFERENCES "app_org"("id"),
  "payment_date"          date NOT NULL,
  "customer_id"           uuid NOT NULL REFERENCES "app_customer"("id"),
  "sales_doc_id"          uuid REFERENCES "app_sales_doc"("id"),
  "razorpay_payment_id"   varchar(64),
  "razorpay_order_id"     varchar(64),
  "amount"                numeric(14,2) NOT NULL,
  "currency"              varchar(3) NOT NULL DEFAULT 'INR',
  "payment_method"        varchar(64),
  "notes"                 text,
  "created_at"            timestamp NOT NULL DEFAULT now()
);
