-- Migration: add attachment_path column to app_vendor_bill
-- Idempotent: ADD COLUMN IF NOT EXISTS
ALTER TABLE "app_vendor_bill"
  ADD COLUMN IF NOT EXISTS "attachment_path" varchar(255);
