# Project Components / BOM — link projects to inventory (Technical Design)

> **Status:** proposed — for review before implementation. 
> **Goal:** let a project pull real **components from inventory** — a
> project-scoped Bill of Materials linked to `app_item`, with live stock 
> availability, soft **reservation**, and **issue/consume** that draws stock
> down through the ledger and rolls **actual material cost** up to the project.
> **Strictly additive**; reuses the existing BOM + stock-ledger plumbing.

## 1. Current state (grounded mapping) 

Most of the plumbing already exists — it's just **disconnected and dormant**.

- **BOM is already project-scoped.** `app_bom_version` (`schema.ts` ~298–309) —
  `id, project_id → app_project (cascade), version, kind` (`app_bom_kind`:
  `EBOM | MBOM`), `revision, parent_version_id, created_by`. `app_bom_line`
  (~311–325) — `version_id → app_bom_version (cascade), ref_des, mpn,
  manufacturer, description, qty numeric(12,4), unit_cost numeric(14,4),
  currency, alternates jsonb, hsn_sac`.
  **➜ Gap: `app_bom_line` has NO `item_id` — BOM lines are free-text MPNs with
  no link to inventory stock.**
- **The ledger already supports project consumption.** `app_stock_movement`
  (~841–861) — signed `qty`, `kind` (`app_stock_movement_kind`:
  `purchase | sale | adjustment | opening | build_consume`), `unit_cost`,
  `location_id → app_warehouse`, **polymorphic `ref_type varchar(32)` +
  `ref_id uuid`**, `note`, `created_by`. `build_consume` is **declared but
  unused**. One write path: `postStockMovement()` (`lib/inventory-ledger.ts`).
- **Locations + reservation already modelled (migration 0016).**
  `app_warehouse` (~869–886) seeds per-org virtual locations incl. a
  **`PRODUCTION`** counterparty. `app_stock_bin` (~893–915) is the rebuildable
  `(item, location)` cache with `on_hand`, **`reserved`**, `valuation_rate`,
  `stock_value` and the invariant **`available = on_hand − reserved`**.
- **Item master.** `app_item` (~506–544) — `code, name, normalized_name, type,
  hsn_sac, default_rate, gst_rate, business_unit, uom, valuation_method,
  **mpn_refs jsonb** ({mpn, manufacturer, seenAt}[])`. The `mpn_refs` list lets
  us auto-match a BOM MPN to an inventory item.
- **Dormancy.** No query / action / component / route references the BOM tables
  today. The app side is greenfield; we are not breaking any existing UI.

**Net:** the BOM tables + the consumption ledger + reservations + the
`PRODUCTION` location already exist. The missing pieces are the **`bom_line →
item` link**, a **reservation ledger**, the **server actions/queries**, and the
**UI**.

## 2. Design principles

1. **Reuse, don't reinvent.** Components live on the existing
   `app_bom_version` / `app_bom_line` (a project's `MBOM`), not a parallel
   "materials" table. Issue/consume uses `postStockMovement` + `build_consume` +
   `ref_type='project'` — no new movement columns.
2. **Ledger stays the single source of truth.** Issuing stock is append-only
   movements; corrections are reversing movements. `reserved` is a **cache**
   rebuildable from a new reservation ledger, exactly as `on_hand` is
   rebuildable from `app_stock_movement`.
3. **Strictly additive & reversible.** New nullable column + new tables + new
   routes. Existing inventory/projects behaviour is untouched throughout.
4. **Internal only — portal walled.** BOM, stock levels, and costs are
   **never** exposed in `portal/customer/*` or via project share tokens. This
   is staff-facing supply-chain data.
5. **Honest availability.** `available = on_hand − reserved`; reservations can't
   exceed available; issues can't exceed on-hand. No negative stock without an
   explicit override movement.

## 3. Data model changes (additive migrations)

### Migration 0018 — link BOM lines to inventory
```sql
ALTER TABLE app_bom_line
  ADD COLUMN IF NOT EXISTS item_id uuid REFERENCES app_item(id);
CREATE INDEX IF NOT EXISTS app_bom_line_item_idx ON app_bom_line(item_id);
-- Optional housekeeping (kept nullable/defaulted, additive):
ALTER TABLE app_bom_line ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
```
- `item_id` is **nullable**: a line may reference an inventory item *or* remain
  a free-text MPN (engineering placeholder not yet stocked). Both coexist.

### Migration 0019 — reservation ledger (Phase 2)
```sql
CREATE TABLE IF NOT EXISTS app_stock_reservation (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       uuid NOT NULL REFERENCES app_org(id),
  item_id      uuid NOT NULL REFERENCES app_item(id),
  location_id  uuid NOT NULL REFERENCES app_warehouse(id),
  project_id   uuid NOT NULL REFERENCES app_project(id) ON DELETE CASCADE,
  bom_line_id  uuid REFERENCES app_bom_line(id) ON DELETE SET NULL,
  qty          numeric(14,3) NOT NULL CHECK (qty > 0),
  status       varchar(16) NOT NULL DEFAULT 'active', -- active | released | consumed
  created_by   text REFERENCES "user"(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  released_at  timestamptz
);
CREATE INDEX IF NOT EXISTS app_stock_reservation_item_loc_idx
  ON app_stock_reservation(org_id, item_id, location_id) WHERE status = 'active';
```
- `app_stock_bin.reserved` becomes a derived cache: `Σ qty WHERE status='active'`
  per `(item, location)` — rebuildable alongside `rebuildBins()`.

> Phase 3 (issue/consume) needs **no schema** — it uses the existing
> `build_consume` kind + `ref_type='project'` / `ref_id` on the ledger.

## 4. Phased plan

### Phase 1 — Add components + planned cost  *(needs 0018; 1b needs 0016)*
- A project detail page gains an internal **"Components / BOM"** section
  (write-gated). A default `MBOM` version (`version='1'`) is created lazily on
  the first add — versioning UI stays hidden for now.
- **Add a component:** typeahead over `app_item` (by `code` / `name` / MPN from
  `mpn_refs`) → add a line `{ itemId, qty, refDes? }`. Free-text MPN lines still
  allowed for not-yet-stocked parts; offer "match to item" suggestions.
- **Planned material cost** = `Σ(qty × unit cost)` where unit cost is the item's
  moving-avg (`app_stock_bin.valuation_rate`, **0016**) or, without 0016, the
  item `default_rate`. Shown on the project; feeds profitability.
- **Phase 1b (needs 0016): live availability** per line — join `item_id →
  app_stock_bin`, sum `on_hand` / `available` across the org's `store`
  locations → render `need N · on-hand M · short S`. Degrades gracefully
  (availability hidden) when 0016 is unapplied.

### Phase 2 — Reserve stock  *(needs 0016 + 0019)*
- `reserveForProject` / `releaseReservation` write `app_stock_reservation` rows
  and update `app_stock_bin.reserved`, guarded by `available = on_hand −
  reserved` (no over-commit). Per-line "Reserve" + project-level "Reserve all
  available". Makes `available` meaningful for purchasing.

### Phase 3 — Issue / consume  *(needs 0016; no new schema)*
- `issueComponentsToProject(projectId, lines[])` → per line
  `postStockMovement({ kind:'build_consume', qty:-n, locationId: storeLoc,
  refType:'project', refId: projectId, unitCost: movingAvg })` **and** mark the
  matching reservation `consumed`. Append-only + auditable.
- A project **Materials ledger** lists issues → **actual** material cost
  (planned vs actual). Shortfalls hand off to reorder/PO (ties into Inventory
  Phase 1, issue #36).

### Phase 4 — Import + versioning  *(later)*
- KiCad/CSV **EBOM import** (reuses dormant `ref_des` / `alternates` +
  `KiCadViewer`), MPN→item auto-match via `mpn_refs`, EBOM↔MBOM revisions
  (`parent_version_id`).

## 5. Server actions & queries (sketch)

```
server/actions/project-bom.ts
  addBomComponent({ projectId, itemId, qty, refDes? })   // lazily ensures MBOM version
  updateBomLine(bomLineId, { qty?, refDes? })
  removeBomLine(bomLineId)
  reserveForProject({ projectId, bomLineId, locationId, qty })   // Phase 2
  releaseReservation(reservationId)                              // Phase 2
  issueComponentsToProject(projectId, lines[])                   // Phase 3

server/queries/project-bom.ts
  getProjectBom(projectId, orgId)
    -> { versionId, lines: [{ id, item{code,name,uom}, mpn, refDes, qty,
         unitCost, onHand?, available?, reserved?, short? }],
         plannedCost, actualCost?, materialsIssued?[] }
```
- All write actions: `requireRole(['ceo','pm','engineer'])`, org-scoped (resolve
  org transitively via `bom_version.project_id → app_project.org_id`), Zod at
  the boundary (per ADR-008).

## 6. UI / UX
- **Project page → Components** (internal, write-gated): table `Item · RefDes ·
  Qty · Unit cost · On-hand · Available · Short`, an "Add component" typeahead,
  inline qty edit, and a totals row (planned / actual material cost). Reuses the
  inventory cockpit look (`InventoryHero` / `GlassStat`, emerald/slate, `rc-*`).
- Phase 2/3 add per-line **Reserve** / **Issue** affordances + a **Materials
  ledger** sub-section.
- **Never** rendered in the client portal.

## 7. Constraints, dependencies & rollout
- **Hard dependency on the inventory foundation.** Availability / reserve /
  issue need **migration 0016 (issue #21, still unapplied on the LAN)**. So the
  full feature is **held behind 0016**. **Phase 1a** (add components + *planned*
  cost from `default_rate`) needs only **0018** and can ship independently of
  0016.
- **Migration-first:** 0018 / 0019 are additive + idempotent, applied on the
  LAN (a DBA issue like #21/#26) **before** merging dependent code.
- **Append-only + cache-rebuildable:** issues are movements; `reserved` is
  rebuilt from `app_stock_reservation`; an invariant test asserts
  `bin.reserved == Σ active reservations` and `bin.on_hand == Σ ledger qty`.
- **Sequencing:** `0016 (#21)` → `0018` (Phase 1) → `0019` (Phase 2) →
  Phase 3 (no migration). Each phase is an independent, build-verified PR.

## 8. Testing
- Unit: planned/actual cost math; `available` guard rejects over-reservation;
  issue rejects over-on-hand; reservation→consume transitions.
- Invariant: `rebuildBins()` + reservation rebuild reconcile to zero drift.
- Integration: add → reserve → issue happy path posts exactly the expected
  `build_consume` movements with `ref_type='project'`.
