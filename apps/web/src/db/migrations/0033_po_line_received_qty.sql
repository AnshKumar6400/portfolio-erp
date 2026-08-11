-- Purchase orders — track cumulative received quantity per PO line so goods
-- receipts (GRNs) can accumulate across multiple partial receipts and drive the
-- partially_received → received transition correctly. Strictly ADDITIVE +
-- IDEMPOTENT: one non-null column defaulting to 0, nothing existing changed.
-- Safe to run and safe to re-run.

ALTER TABLE "app_purchase_order_line"
  ADD COLUMN IF NOT EXISTS "received_qty" numeric(12, 3) NOT NULL DEFAULT '0';
