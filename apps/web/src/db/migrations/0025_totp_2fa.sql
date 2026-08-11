-- Migration 0025: Add TOTP 2FA columns to the user table
-- Additive + Idempotent: uses ADD COLUMN IF NOT EXISTS
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "totp_secret" text;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "totp_enabled" boolean NOT NULL DEFAULT false;
