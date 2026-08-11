-- Migration: widen app_item.name from varchar(255) to text
-- Large imports carry parsed item descriptions longer than 255 chars. The
-- column is widened to text so full names are stored untruncated. varchar→text
-- is a metadata-only change in Postgres (no table rewrite, no data loss).
ALTER TABLE "app_item" ALTER COLUMN "name" SET DATA TYPE text;
