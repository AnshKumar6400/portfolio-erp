-- Migration: add mpn and manufacturer columns to app_item
-- Idempotent: ADD COLUMN IF NOT EXISTS
ALTER TABLE "app_item"
  ADD COLUMN IF NOT EXISTS "mpn" varchar(128);

ALTER TABLE "app_item"
  ADD COLUMN IF NOT EXISTS "manufacturer" varchar(255);
