# Inventory Module — Modernization Research (2025–2026)

> Research brief for upgrading the Rapid Circuitry ERP inventory module
> (Next.js 16 · Drizzle ORM · PostgreSQL) toward a real electronics-manufacturing
> inventory backbone. Compiled from a survey of the leading open-source projects
> and the electronics-parts ecosystem. Every external claim is cited inline.

## TL;DR

- **There is no turnkey TypeScript inventory engine to adopt.** The strongest
  *stack* match (Medusa — Node/TS/Postgres, MIT) is commerce-shaped; the
  strongest *domain* match (InvenTree — purpose-built for electronics, MIT) is
  Django. **The win is copying proven data models into Drizzle, not adopting a
  dependency.**
- **The pattern that matters most:** an **immutable, append-only stock ledger**
  plus a **denormalized per-location balance cache ("Bin")** (ERPNext's
  *Stock Ledger Entry + Bin*), with **double-entry virtual-location moves**
  (Odoo) so receipts / scrap / transfers / counts are all uniform balanced
  moves, **reservations** for available-to-promise (Medusa), and the
  **three-tier part model + parametric components** for electronics (InvenTree).
  Everything else (ATP, valuation, reconciliation) falls out of it.
- **Differentiators where no OSS helps:** **MSL floor-life tracking** and
  **SMT feeder/reel setup management** — purpose-built features a real PCB shop
  needs and that no open-source tool provides.
- **Licensing:** InvenTree is **MIT** (safe to emulate). ERPNext (GPL-3.0),
  Odoo (LGPL-3.0) and Part-DB (AGPL-3.0) — copy **concepts, not code**.

---

## 1. The open-source landscape

| Project | Repo | Stars | License | Stack | Inventory strength |
|---|---|---|---|---|---|
| **ERPNext (Stock)** | github.com/frappe/erpnext | ~36k | GPL-3.0 | Python/Frappe, MariaDB/PG | Reference **Stock Ledger Entry + Bin**, perpetual inventory, FIFO/moving-avg valuation |
| **Odoo Inventory** | odoo/odoo | ~40k+ | LGPL-3.0 (Community) | Python + PostgreSQL | **Double-entry stock moves**, putaway/removal (FIFO/FEFO/LEFO), landed cost, routes |
| **InvenTree** | github.com/inventree/InvenTree | ~7.2k | **MIT** | Django + **React/TS**, PostgreSQL | **Best electronics fit**: 3-tier parts, parametric search, KiCad/Altium BOM, builds, cascading locations, label printing |
| **Medusa** | github.com/medusajs/medusa | ~31k | **MIT** | **Node/TS** + Postgres | Most adaptable: isolated Inventory + Stock-Location modules, **reservations (ATP)**, inventory kits |
| **OpenBoxes** | github.com/openboxes/openboxes | ~664 | EPL-1.0 | Grails/Groovy | **Lot + expiry, FEFO picking, recall traceability**, demand forecasting |
| **Spree / Solidus** | spree/spree · solidusio/solidus | ~15k / ~4.7k | BSD-3 | Rails | Multi-warehouse, stock coordinator/allocator, backorders |
| **Snipe-IT** | github.com/grokability/snipe-it | ~14k | AGPL-3.0 | Laravel | Asset/serial lifecycle (checkout/checkin) — asset-centric |
| **grocy** | github.com/grocy/grocy | ~9k | MIT | PHP + SQLite | Lightweight batch/expiry + barcode consume/purchase UX |
| **Part-DB** | github.com/Part-DB/Part-DB-server | — | **AGPL-3.0** | PHP/Symfony | Electronics parts + **KiCad** integration + supplier **info-providers** |

Sources: [erpnext](https://github.com/frappe/erpnext) · [InvenTree](https://github.com/inventree/InvenTree) · [Odoo inventory](https://www.odoo.com/app/inventory-features) · [Medusa multi-warehouse](https://medusajs.com/blog/announcing-multi-warehouse/) · [OpenBoxes](https://openboxes.com/features/) · [Part-DB](https://github.com/Part-DB/Part-DB-server) · [InvenTree deep-dive](https://www.blog.brightcoding.dev/2025/09/05/open-source-inventory-management-for-parts-stock-tracking-a-deep-dive-into-inventree/)

**Most relevant to us:** **InvenTree** (domain/electronics, MIT — emulate the model), **Medusa** (stack, MIT — easiest read for a Drizzle port of reservations/kits), **ERPNext + Odoo** (the accounting-grade ledger/valuation *patterns* — concepts only).

## 2. Advanced features that define modern systems

- **Multi-warehouse + bin hierarchy** — tree of locations down to rack/bin
  (ERPNext warehouse tree + putaway; InvenTree cascading locations; Medusa
  separates `StockLocation` from `InventoryLevel`). [[Medusa](https://medusajs.com/blog/announcing-multi-warehouse/)]
- **Lot/batch + expiry** — best in **OpenBoxes** (FEFO auto-pick + recall id). [[OpenBoxes](https://openboxes.com/features/)]
- **Serial tracking** — ERPNext serials; Snipe-IT per-unit lifecycle.
- **Valuation + stock ledger** — Odoo: Standard / AVCO / FIFO
  ([cheat sheet](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/inventory_valuation/cheat_sheet.html)); ERPNext computes `valuation_rate`
  per SLE with a FIFO `stock_queue` + `qty_after_transaction` running balance
  ([SLE source](https://github.com/frappe/erpnext/blob/develop/erpnext/stock/doctype/stock_ledger_entry/stock_ledger_entry.py)).
- **Reorder points + safety stock** — `ROP = (avg daily usage × lead time) +
  safety stock`; `safety stock = Z(service level) × σ(demand over lead time)`
  ([NetSuite ROP](https://www.netsuite.com/portal/resource/articles/inventory-management/reorder-point-rop.shtml), [Gain Systems](https://gainsystems.com/blog/reorder-point-vs-safety-stock-balancing-inventory-in-retail/)).
- **Reservations / ATP** — Medusa `Reservation` holds qty at a location
  ([docs](https://docs.medusajs.com/user-guide/inventory/reservations)); ERPNext Bin formula
  `Projected = Actual + Ordered + Planned + Requested − Reserved`
  ([Projected Qty](https://docs.frappe.io/erpnext/projected-quantity)).
- **Kitting / BOM / builds** — **InvenTree** validates BOMs against live stock
  and auto-allocates oldest reels on builds ([deep-dive](https://www.blog.brightcoding.dev/2025/09/05/open-source-inventory-management-for-parts-stock-tracking-a-deep-dive-into-inventree/)); Medusa Inventory Kits
  ([docs](https://docs.medusajs.com/resources/commerce-modules/inventory/inventory-kit)).
- **Landed cost** — Odoo folds freight/customs/duty into valuation
  ([docs](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/inventory_valuation/landed_costs.html)) — relevant for imported components into India.
- **ABC / FSN + cycle counting** — class items 80/20 and count A-items more
  often, fixing variance continuously instead of an annual freeze
  ([NetSuite ABC](https://www.netsuite.com/portal/resource/articles/inventory-management/abc-inventory-analysis.shtml)); ERPNext implements **Stock Reconciliation**.

## 3. Electronics-specific (the part that makes us different)

### InvenTree — the model to emulate ([repo](https://github.com/inventree/InvenTree), MIT)
- **Three-tier parts** — internal **Part** → **Manufacturer Part** (MPN) →
  **Supplier Part** (SKU, pack size, MOQ, price breaks). One internal part →
  many manufacturer parts → many supplier parts. *The single most important
  pattern to copy.* ([suppliers](https://docs.inventree.org/en/latest/purchasing/supplier/))
- **Unit-aware parametric parameters** from category templates — filter by
  capacitance/voltage/tolerance in any compatible unit; best-in-class for
  components. ([parameters](https://docs.inventree.org/en/latest/concepts/parameters/))
- **Append-only stock tracking** — every adjustment auto-creates a tracking
  entry (immutable audit). ([stock tracking](https://docs.inventree.org/en/1.2.x/stock/tracking/))
- **Batch + serial** traceability; **build orders** consume + allocate stock;
  **PO/SO** convert line-items ⇄ stock with **pack-size math** and price breaks
  ([purchase order](https://docs.inventree.org/en/latest/purchasing/purchase_order/)); pluggable **barcode** decode pipeline
  (`POST /api/barcode/`, plugins attempt decode) ([barcodes](https://docs.inventree.org/en/1.1.x/barcodes/)).
- **Reels** = multiple stock items + supplier pack size + interchangeable-stock
  allocation ([reel discussion](https://github.com/inventree/InvenTree/discussions/6711)).

### Part-DB — KiCad + supplier integration reference ([repo](https://github.com/Part-DB/Part-DB-server), **AGPL** — reference only)
- Parametric search, multi-location with price, **KiCad BOM import + serve
  back to KiCad** via the KiCad-8 HTTP-library format
  ([KiCad: Part-DB](https://www.kicad.org/external-tools/partdb/)), barcode label gen + webcam scan, REST API.
- **Information-Provider system** — one pluggable abstraction over **Octopart,
  Digi-Key, Farnell, LCSC, TME** that auto-populates name/manufacturer/params/
  datasheet/price on part creation. *The pattern to copy for supplier data.*
- **PartKeepr is dead** (archived July 2025) — do not build on it
  ([repo](https://github.com/partkeepr/PartKeepr)).

### Supplier / parts-data APIs
| Provider | Protocol / data | Auth | Limits |
|---|---|---|---|
| **Nexar / Octopart** | **GraphQL**; 70M+ parts; stock, price, **lifecycle**, **lead time**, datasheets, parametric | OAuth client-credentials | Free "Welcome 1K" = **1,000 calls/month** ([Nexar](https://nexar.com/api), [Octopart→Nexar](https://octopart.com/business/api/v4/api-transition)) |
| **Digi-Key** | REST; price & inventory, parametric, datasheets, ordering | OAuth 2.0 | **120/min, 1,000/day** ([FAQ](https://developer.digikey.com/faq)) |
| **Mouser** | REST; search, availability, pricing | API key | **30/min, 1,000/day** ([API hub](https://www.mouser.com/api-hub/)) |
| **TME** | REST; catalog, real-time stock, per-account price | API key | free w/ account ([TME devs](https://developers.tme.eu/en)) |
| **LCSC** | real-time pricing | gated | **no open API** (partner-only) ([LCSC](https://www.lcsc.com/faqs/api)) |

OSS clients: Digi-Key `peeter123/digikey-api` (Py), Mouser `sparkmicro/mouser-api`
(Py); **Part-DB's provider interface** is the best architectural reference.
No first-class TS SDKs — all are plain REST/GraphQL, trivial to wrap with
`fetch`; **cache responses in Postgres** to respect daily caps.

### EDA / BOM integration
- **KiCad 7+** Symbol Fields Table → CSV export (Manufacturer/MPN/Supplier as
  custom fields); **Altium** CSV/XLSX has *different* columns → use a
  **column-mapping-driven importer** ([KiCad BOM](https://pcbsync.com/how-to-generate-bom-files-from-kicad/)).
- **KiCad Database Library** connects KiCad to an **external SQL DB via ODBC**,
  officially tested with **PostgreSQL** — *we could expose a read-view KiCad
  connects to directly.* KiCad-8 **HTTP Library** (token-auth REST) is the
  cleaner long-term path ([KiCad HTTP/DB libs](https://dev-docs.kicad.org/en/apis-and-binding/http-libraries/index.html)).

### Electronics stock concerns to model
| Concern | Model | OSS coverage |
|---|---|---|
| **Reels / SMT feeders** | stock↔reel qty, supplier pack size, allocate across reels | InvenTree (loose); **feeder mgmt: none** |
| **MSL & floor-life** | MSL class + per-reel exposure clock, bake/reset, alerts (MSL3=168h, MSL4=72h…) | **None** — build ourselves ([Cofactr MSL](https://www.cofactr.com/articles/boiling-down-msl)) |
| **Lot / date-code** | batch + date code per stock item; genealogy | InvenTree ✓; Part-DB ✗ |
| **RoHS / compliance** | flags + docs + country-of-origin | parameter pattern (both) |
| **Min-stock / reorder** | min level, ROP, MOQ from supplier part | InvenTree ✓, Part-DB ✓ |

## 4. Libraries (TypeScript-friendly)

- **Barcode/QR scan (browser):** `@zxing/library` (Apache-2.0, multi-format
  engine — recommended), `html5-qrcode` (Apache-2.0, turnkey UI but stalled),
  `quagga2` (MIT, 1D, maintained). ([comparison](https://scanbot.io/blog/popular-open-source-javascript-barcode-scanners/))
- **Barcode/label gen:** `bwip-js` (MIT, 100+ symbologies incl. **DataMatrix**
  for tiny parts), `JsBarcode` (MIT, lighter 1D). ([bwip-js](https://github.com/metafloor/bwip-js))
- **Forecasting helpers:** `nostradamus` (Holt-Winters), `zodiac-ts` (exp.
  smoothing) — small/older; adequate to feed avg-daily-usage + σ for ROP.

## 5. Patterns to adopt (mapped to Drizzle/Postgres)

1. **ERPNext SLE + Bin** — immutable append-only `stock_ledger` (signed delta,
   running balance, valuation_rate, stock_value) + a denormalized `bin` cache
   keyed `(item, location)` updated in the same transaction; Bin is rebuildable
   from the ledger. ATP comes free from the Bin formula. ([SLE](https://github.com/frappe/erpnext/blob/develop/erpnext/stock/doctype/stock_ledger_entry/stock_ledger_entry.py), [Bin](https://github.com/frappe/erpnext/blob/develop/erpnext/stock/doctype/bin/bin.py))
2. **Odoo double-entry moves** — every operation is a move between two
   locations, including **virtual locations** (Supplier, Customer,
   Inventory-Loss, Production); receipts/scrap/counts become ordinary balanced
   moves. ([double-entry](https://odoo-users.readthedocs.io/en/latest/inventory/overview/concepts/double-entry.html))
3. **Medusa InventoryItem / Level / Reservation** — the TS-native expression of
   the same ideas; available-to-sell = `stocked − reserved`; copy **Inventory
   Kits** for builds. ([concepts](https://docs.medusajs.com/resources/commerce-modules/inventory/concepts))
4. **InvenTree** for electronics — three-tier parts, unit-aware parametrics,
   batch/serial, BOM→build allocation, barcode pipeline.

---

## 6. Where our module stands (gap analysis)

Our current module (see `docs/design/inventory-phase-0-foundation.md` for the
full mapping) is a solid MVP: an **event-sourced single ledger**
(`app_stock_movement`, on-hand = `SUM(qty)`), an item master (`app_item`) with
accumulated **MPN refs** (JSONB), and a standout **multi-vendor PDF invoice
import** (Mouser/DigiKey/Evelta/Robu parsers + AI normalization). Gaps:

- **GRN receipts & deliveries do not move stock**; `sale` / `build_consume`
  movement kinds are declared in the enum but **unimplemented**.
- No **locations/bins**, **UOM/pack-size**, **lot/serial/date-code**,
  **valuation** (cost stored but unused), **reorder/safety-stock**,
  **reservations**, **cycle count/ABC**, or **barcode**.
- Electronics: `mpn_refs` is reference-only (dedupe on import) — no real
  **manufacturer/supplier part tiers**, **parametric specs**, **reels**,
  **MSL/floor-life**, **lifecycle/EOL**, or **supplier APIs**; `app_bom_line`
  exists but is **not linked to `app_item`** and there are no build orders.

## 7. Phased roadmap

**Phase 0 — Accounting-grade foundation:** ledger + **bin cache** +
**locations/bins**; close the **stock-flow loops** (GRN receipt → +stock,
delivery dispatch → −stock; implement `sale`/`build_consume` as
virtual-location moves); **UOM + pack-size**; **moving-average valuation**.

**Phase 1 — Electronics depth:** three-tier part model; unit-aware parametric
attributes; lot/batch + serial + date-code; **BOM → build orders**; supplier
**InfoProvider** abstraction (Digi-Key / Mouser / TME / Nexar, cached);
**reorder points** + low-stock + auto-PO suggestions.

**Phase 2 — Differentiators & ops:** **MSL floor-life** tracking; **SMT
feeder/reel** management; **barcode/QR** scan-to-receive/issue/count + DataMatrix
labels; **cycle counting / reconciliation** + ABC/FSN; **KiCad bridge**
(Postgres Database-Library read-view now, HTTP-library later) + mapping-driven
BOM importer (KiCad + Altium).

> Phase 0 technical design (Drizzle schema, migration plan, coexistence with the
> existing `app_stock_movement`) is detailed in
> `docs/design/inventory-phase-0-foundation.md`.
