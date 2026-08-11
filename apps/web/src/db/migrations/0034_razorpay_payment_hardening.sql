-- Binds payment OTPs to a single document and prevents gateway-payment replay.
-- Existing OTP rows are login tokens and intentionally retain the default purpose.
ALTER TABLE "app_otp_token"
  ADD COLUMN IF NOT EXISTS "purpose" varchar(32) NOT NULL DEFAULT 'login',
  ADD COLUMN IF NOT EXISTS "sales_doc_id" uuid REFERENCES "app_sales_doc"("id") ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS "app_otp_token_payment_lookup_idx"
  ON "app_otp_token" ("email", "purpose", "sales_doc_id", "expires_at")
  WHERE "consumed_at" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "app_customer_payment_razorpay_payment_id_unique"
  ON "app_customer_payment" ("razorpay_payment_id")
  WHERE "razorpay_payment_id" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "app_customer_payment_razorpay_order_id_unique"
  ON "app_customer_payment" ("razorpay_order_id")
  WHERE "razorpay_order_id" IS NOT NULL;
