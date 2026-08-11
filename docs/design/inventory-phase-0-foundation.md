# Inventory Phase 0 — Accounting-Grade Foundation (Technical Design)

> **Status:** proposed — for review before implementation.
> **Scope:** make the stock system location-aware, valuation-aware, and
> auditable, and close the stock-flow loops — **additively**, without breaking
> anything that works today. No changes to Frappe `tab*` objects; only new
> `app_*` tables + additive columns.

## 1. Current state (grounded mapping)

- **Ledger:** `app_stock_movement` (`schema.ts` ~835–851) — `id, org_id,
  item_id, qty numeric(14,3)` *(signed: +in / −out)*, `kind`
  (`app_stock_movement_kind`: `purchase | sale | adjustment | opening |
  build_consume`), `unit_cost numeric(14,2)`, `ref_type varchar(32)`,
  `ref_id uuid`, `note`, `created_by`, `created_at`. Index `(org_id, item_id)`.
- **On-hand is derived:** `SUM(qty)` per item (`getStockOnHand`,
  `queries/inventory.ts` ~37–62). **No balance table.**
- **Item master:** `app_item` (~503–538) — `code, name, normalized_name, type,
  hsn_sac, default_rate, gst_rate, business_unit, mpn_refs jsonb, …`. **No UOM,
  category, location, reorder, or valuation fields.**
- **Movement creators:** manual adjustment, PDF import (`kind=purchase`,
  `ref_type=inventory_import`), vendor-bill receipt (`kind=purchase`,
  `ref_type=vendor_bill`). **GRN and deliveries create NO movements.**
  `sale` / `build_consume` kinds are **declared but unused**.

## 2. Design principles

1. **Ledger stays the single source of truth.** Append-only; corrections are
   new reversing movements, never edits. (Add a DB guard against `UPDATE`/
   `DELETE` on the ledger.)
2. **The Bin is a cache, not truth** — denormalized `(item, location)` balance,
   updated in the same transaction as each movement and **fully rebuildable**
   from the ledger (a `rebuildBins()` job + an invariant test guarantee it can
   never silently drift).
3. **Strictly additive & reversible.** New tables + nullable columns + a seeded
   default location. Existing queries keep working unchanged throughout.
4. **Behaviour changes are flagged + idempotent.** Wiring GRN/delivery to move
   stock is feature-flagged and idempotent per source document (reusing the
   existing "refuse if movements already exist for this ref" pattern).

## 3. Proposed schema (Drizzle / Postgres)

### 3.1 Locations — `app_warehouse`
Hierarchical physical + **virtual** locations (Odoo-style), so receipts, scrap,
and counts are ordinary moves rather than special cases.

```ts
export const appWarehouseKind = pgEnum('app_warehouse_kind', [
  'store',      // physical stock location / bin
  'virtual',    // supplier | customer | production | loss | opening (non-physical)
]);

export const appWarehouse = pgTable('app_warehouse', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => appOrg.id),
  code: varchar('code', { length: 64 }).notNull(),
  name: text('name').notNull(),
  kind: appWarehouseKind('kind').notNull().default('store'),
  parentId: uuid('parent_id'),            // self-FK for warehouse → bin tree
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({ orgCodeUq: uniqueIndex('app_warehouse_org_code_uq').on(t.orgId, t.code) }));
```
Seed per org: `MAIN` (store) + virtual `SUPPLIER`, `CUSTOMER`, `PRODUCTION`,
`LOSS`, `OPENING`.

### 3.2 Movement gains a location
```ts
// ALTER app_stock_movement:
locationId: uuid('location_id').references(() => appWarehouse.id),   // nullable (backfilled to MAIN)
```
On-hand per `(item, location)` = `SUM(qty)` filtered by `location_id`.
**Transfers** = two movements sharing `ref_id` (`−qty` at A, `+qty` at B).
**Scrap** = `−qty` against the `LOSS` virtual location.
*(Full two-sided `from/to` moves are noted as a future option; the
single-`location_id` + virtual-location convention preserves today's signed-qty
ledger and is the smaller, safer step.)*

### 3.3 Balance cache — `app_stock_bin`
```ts
export const appStockBin = pgTable('app_stock_bin', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => appOrg.id),
  itemId: uuid('item_id').notNull().references(() => appItem.id),
  locationId: uuid('location_id').notNull().references(() => appWarehouse.id),
  onHand: numeric('on_hand', { precision: 14, scale: 3 }).notNull().default('0'),
  reserved: numeric('reserved', { precision: 14, scale: 3 }).notNull().default('0'), // Phase 1 (ATP)
  valuationRate: numeric('valuation_rate', { precision: 14, scale: 4 }).notNull().default('0'),
  stockValue: numeric('stock_value', { precision: 14, scale: 2 }).notNull().default('0'),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (t) => ({ uq: uniqueIndex('app_stock_bin_item_loc_uq').on(t.orgId, t.itemId, t.locationId) }));
```
`available = onHand − reserved`. Rebuildable from the ledger.

### 3.4 Item additions (minimal for Phase 0)
```ts
// ALTER app_item:
uom: varchar('uom', { length: 16 }).notNull().default('Nos'),
valuationMethod: varchar('valuation_method', { length: 16 }).notNull().default('moving_avg'),
// (min_stock / reorder_point / category land in Phase 1)
```

## 4. Migration (additive, idempotent)

A single migration `00NN_inventory_locations_bins.sql` — all statements
`IF NOT EXISTS` / guarded so it is safe to re-run:

1. `CREATE TYPE app_warehouse_kind …` (guarded).
2. `CREATE TABLE app_warehouse …`, `CREATE TABLE app_stock_bin …`.
3. `ALTER TABLE app_stock_movement ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES app_warehouse(id);`
4. `ALTER TABLE app_item ADD COLUMN IF NOT EXISTS uom varchar(16) NOT NULL DEFAULT 'Nos', ADD COLUMN IF NOT EXISTS valuation_method varchar(16) NOT NULL DEFAULT 'moving_avg';`
5. **Seed** the `MAIN` + virtual warehouses per existing `app_org`.
6. **Backfill** `app_stock_movement.location_id = MAIN` where null.
7. **Build** `app_stock_bin` from the ledger (`SUM(qty)` per item; moving-avg
   `valuation_rate` from inbound `unit_cost`).
8. Indexes; optional `REVOKE UPDATE, DELETE ON app_stock_movement` (or a trigger)
   to enforce append-only.

> **Application:** like migration `0014`, this runs against the **live shared
> Postgres** which this cloud container cannot reach — it will be applied via
> the local Cowork/Desktop-Commander session, with a rolled-back smoke test
> first. The migration is purely additive (no `tab*` touched, no data
> destroyed), so it is low-risk.

## 5. Coexistence / non-breaking rollout

- **Reads:** introduce `getStockOnHandByLocation()` reading `app_stock_bin`;
  keep the existing ledger-`SUM` `getStockOnHand()` as the fallback/validator.
  The inventory list shows the same totals throughout (bin total == ledger sum).
- **Writes:** a single `postStockMovement(tx, {...})` helper writes the ledger
  row **and** upserts the bin in the same transaction (moving-avg update on
  inbound). All existing creators (adjustment, import, bill-receipt) route
  through it — same behaviour, now location- + valuation-aware.
- **`rebuildBins(orgId)`** recomputes all bins from the ledger; a unit test
  asserts `bin.onHand == ledgerSum` for every item after a randomized sequence
  of moves (the drift guarantee).

## 6. Closing the stock-flow loops (feature-flagged)

- **GRN receipt** (`createGrn`): on receipt, post `purchase` movements
  (`ref_type=grn`, `ref_id=grnId`, `unit_cost` from the PO/bill, location =
  receiving store) — idempotent per GRN.
- **Delivery dispatch** (`markDispatched`): post `sale` movements
  (`ref_type=delivery`, `ref_id=deliveryId`, `−qty`) — idempotent per delivery;
  guard against negative on-hand (configurable allow-backorder).
- Behind a per-org flag so we can enable it deliberately after the migration
  lands and bins are verified.

## 7. Valuation (moving average)

On inbound at a location: `new_rate = (old_qty·old_rate + in_qty·in_cost) /
(old_qty + in_qty)`; outbound consumes at the current `valuation_rate`.
`stock_value = on_hand · valuation_rate`. Landed-cost allocation (freight/
customs for imports) is a Phase 1 add-on.

## 8. Testing

- Unit: `postStockMovement` ledger+bin invariants; moving-avg math;
  `rebuildBins` equals ledger sum; transfer conserves total; idempotency of
  GRN/delivery posting.
- The build gate (`tsc` · `biome` · `next build`) on every commit.

## 9. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Shared **production** Postgres | Additive-only migration; no `tab*` touched; rolled-back smoke test in Cowork before commit |
| Bin cache drift | Rebuildable from ledger + invariant unit test + periodic reconcile |
| GRN/delivery behaviour change | Feature-flagged, idempotent per source doc, allow-backorder configurable |
| Double-counting on backfill | Idempotent build; guard so enabling loops doesn't re-post historical docs |

## 10. Open decisions (need your call)

1. **Single-`location_id`** moves (smaller, preserves today's ledger) vs full
   **two-sided `from/to`** Odoo moves now (more rigorous, bigger change). *Recommend: single-location now, two-sided later.*
2. **Append-only enforcement** via `REVOKE UPDATE/DELETE` vs a trigger vs
   app-level only. *Recommend: REVOKE (DB-enforced) once we confirm no code edits movements.*
3. **Enable the GRN/delivery stock loops** immediately after migration, or keep
   them behind the flag until you've watched the bins for a cycle. *Recommend: ship dark, enable after one verified cycle.*
4. **Valuation default** moving-average (recommended) vs FIFO layers from day one.

---

*Next step on approval: implement §3–§8 as a build-gated draft PR (schema +
migration + `postStockMovement` + `rebuildBins` + tests), with the GRN/delivery
loops shipped behind the flag.*
