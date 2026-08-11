# Inventory Import + Name Normalization, Vendor-Bill Decouple — Design

**Date:** 2026-06-04
**Status:** Approved (design); pending implementation plan
**Author:** Aditya + Claude

## Summary

Three connected changes:

1. **Decouple vendor bills from inventory.** Vendor bills no longer parse PDFs or
   create/stock inventory items. A bill is manual data entry plus an optional
   **reference scan/PDF** attachment.
2. **Move invoice reading into Inventory** as a dedicated **Inventory Import**
   feature: deterministic per-vendor parsing on the server, name normalization in
   the browser, a review-and-confirm step, then stock-in.
3. **Group inventory by a normalized (canonical) name, not by UUID/MPN.** Two lines
   that normalize to the same name are the *same item* and their quantities combine.
   Manufacturer part numbers (mfg#/MPN) are kept **for reference only**.

### Worked example (acceptance target)

Importing a 10k resistor (Yageo), a 10k resistor (Vishay), and a 30k resistor and
confirming yields:

- **Resistor 10k → quantity 2** (carrying both Yageo and Vishay part numbers as reference)
- **Resistor 30k → quantity 1**

ESP32 variants (different mfg#s, e.g. ESP32-WROOM-32, ESP32-WROOM-32E) all normalize
to the single canonical item **ESP32**, each variant's mfg# stored as a reference.

## Key decisions

| Topic | Decision |
| --- | --- |
| Grouping key | **Normalized name only.** The canonical name itself carries the distinguishing value ("Resistor 10k" vs "Resistor 30k"). Manufacturer/MPN are metadata, never identity. |
| "Remove UUID" meaning | The DB `id` (uuid) **stays** — invoices/POs/stock movements reference items by it. What changes is the *"are these the same item?"* key: from MPN/SKU/code to **normalized name**. |
| mfg# storage | A **list** of `{mpn, manufacturer}` references per item (one canonical item can have many mfg#s). Reference-only. |
| Vendor-bill PDF | **Reference scan only — fully manual.** No parsing (deterministic or AI), no item creation, no stock. PDF stored as attachment. |
| LLM role | **Normalization only.** Deterministic parsers extract lines; the LLM only canonicalizes each description. Unknown invoices → manual entry. |
| LLM hosting | **In-browser WebLLM (WebGPU).** No server container, no hosted cost, no LAN/Vercel reachability problem. Runs on the import machine (confirmed: desktop, Chrome/Edge). |
| LLM model | **Qwen2.5-7B-Instruct (`q4f16_1`)** via WebLLM — strong instruction-following for canonicalization; ~4–5 GB one-time cached download; recommend a 16 GB-RAM desktop. Graceful manual fallback if WebGPU/model is unavailable. |
| Commit model | **Review & confirm.** Editable suggestions; stock posted only on explicit Confirm. |
| Old OpenAI fallback | **Deleted** (`ai-fallback.ts`, `AI_*` env vars) — no remaining consumer. |

## Architecture

### Data model changes (`apps/web/src/db/schema.ts`, `app_item`)

- **Add `normalized_name varchar(255)`** — the grouping key (lowercased canonical
  form, e.g. `resistor 10k`). **Unique per org** via a partial unique index
  `(org_id, normalized_name) WHERE normalized_name IS NOT NULL`.
- **Add `mpn_refs jsonb`** (default `[]`) — array of `{ mpn, manufacturer, seenAt }`
  references. Reference-only; never used for matching. This is the **only** place
  mfg# data lives.
- **Drop the recently-added single `mpn` / `manufacturer` columns** (added in commits
  038345e/786a54a; **no data yet**). They're superseded by `mpn_refs`, so we remove
  them rather than carry a redundant primary-reference field.
- `id`, `code`, all FKs unchanged. `code` continues to be required+unique and is
  **auto-generated** from the canonical name (slug, e.g. `RESISTOR-10K`, with a
  numeric suffix on collision).

Migration: add `normalized_name` + `mpn_refs` + the partial unique index; **drop**
`app_item.mpn` and `app_item.manufacturer`. No backfill required for existing rows
(`normalized_name` nullable; existing items simply aren't auto-grouped until
edited/re-imported).

### Vendor bills (decouple)

Files: `apps/web/src/server/actions/vendor-bills.ts`,
`apps/web/src/server/schemas/vendor-bill.ts`,
`apps/web/src/app/(app)/vendor-bills/new/*`.

- **Delete** `resolveOrCreateItem()` and its invocation in `createVendorBill()`.
- **Delete** `recordPurchaseStockIn()` and its invocation — bills no longer post stock.
- **Remove** `mpn`, `manufacturer`, `partNumber` from the vendor-bill line schema and
  form state.
- **Remove** `_PdfImportSection.tsx` from the new-bill page and the
  `/api/vendor-bills/import` route (parsing path).
- **Add** a simple "Reference scan/PDF" file input on the new-bill form that uploads
  the file and stores its path in the existing `app_vendor_bill.attachment_path`
  column. No parsing of its contents.
- **Drop `app_vendor_bill_line.item_id`** (no data yet). Vendor-bill lines no longer
  reference inventory items at all; the FK to `app_item` goes away.

### Inventory Import (new feature)

**Entry point:** an **Import** button on the Inventory page
(`apps/web/src/app/(app)/inventory/`).

**Server route** `POST /api/inventory/import` (new; reuses the deterministic parsers
that currently live under `apps/web/src/server/invoice-parsers/`):

1. Accept multipart PDF upload; save under `UPLOADS_DIR/invoices/<uuid>.pdf`.
2. `extractPdfText()` → `parseInvoice(text)` (deterministic per-vendor parser).
3. Respond with:
   - `lines`: `ParsedLine[]` (description, qty, unitRate, mpn?, manufacturer?, hsnSac?)
   - `existingNames`: the org's current canonical names (for in-browser matching context)
   - `attachmentPath`, `source` (`'parser' | 'manual'`)
4. If no vendor detected (`source: 'manual'`) → client shows empty editable rows for
   manual entry; the file is still stored.

The deterministic parsers, `types.ts`, `index.ts`, and `extract-text.ts` are **kept**
and reused. `ai-fallback.ts` and the `AI_*` env vars are **removed**.

### In-browser normalization (WebLLM)

A client-side module (e.g. `apps/web/src/lib/normalize/webllm-normalizer.ts`) using
WebLLM (WebGPU). Loaded lazily on the review screen.

- **Model:** **`Qwen2.5-7B-Instruct-q4f16_1-MLC`** (a strong instruct model, ~4–5 GB
  q4 weights) downloaded + cached in the browser on first use; recommend a 16 GB-RAM
  desktop. (`Llama-3.1-8B-Instruct-q4f16_1-MLC` is an equivalent alternative.)
- **Pre-clean (deterministic, always runs first):** uppercase, collapse whitespace,
  strip vendor SKUs / catalog noise.
- **Prompt:** given the cleaned description **and the `existingNames` list**, return
  either an existing canonical name (reuse) or a new concise canonical name. The model
  is instructed to follow company convention: collapse model variants to the family
  name (ESP32), but keep distinguishing values separate (10k vs 30k).
- **Matching:** the returned canonical name is matched to an existing item by exact
  `normalized_name` (case-insensitive). Match → existing item; no match → new item.
- **Graceful degradation:** if WebGPU/model is unavailable, the suggested name
  defaults to the pre-cleaned description and the user edits by hand. **Import never
  hard-fails on the LLM.**

### Review & Confirm UI

A client review table rendered after parse:

| Original line | Suggested canonical name (editable) | Qty | Status |
| --- | --- | --- | --- |
| `CRGCQ0805F10K Yageo ...` | `Resistor 10k` | 2 | matches existing ✓ |
| `RC0805FR-0730KL Vishay ...` | `Resistor 30k` | 1 | new item |

- Names are editable; editing recomputes the match status live.
- Two rows can be merged by giving them the same canonical name (quantities sum).
- **Confirm** posts to a server action that, inside a transaction:
  1. For each canonical name: find item by `(org_id, normalized_name)`; else create a
     new `app_item` (generate `code` slug, set `name`, `normalized_name`, `type`,
     `hsn_sac`, `business_unit`, seed `mpn_refs` from the line's mfg# if present).
  2. For existing items, append any new `{mpn, manufacturer}` to `mpn_refs`
     (dedup by `mpn`).
  3. Insert `app_stock_movement` rows: `kind = 'purchase'`,
     `unit_cost` = invoice unit rate, `ref_type = 'inventory_import'`,
     `ref_id` = a per-import uuid, `note` = source filename.
  4. **Idempotency:** skip if movements already exist for that import `ref_id`.

## Data flow

```
[Inventory page] --upload PDF--> POST /api/inventory/import
        |                                   |
        |                     server: extract text -> deterministic parse
        |                                   |
        |<-- lines + existingNames + attachmentPath --
        |
[Review screen] -- per line --> WebLLM normalize (browser, WebGPU)
        |                                   |
        |  editable table (name/qty/match status); user fixes/merges
        |
        +-- Confirm --> server action (tx):
                          create/find items by normalized_name
                          append mpn_refs
                          insert purchase stock movements (idempotent)
```

## Error handling

- **No vendor detected:** `source: 'manual'`; empty editable rows; file still stored.
- **WebGPU/model unavailable:** fall back to pre-cleaned names; manual edit; no failure.
- **Duplicate import (same file/ref):** idempotent — movements not double-posted.
- **Code slug collision:** append numeric suffix until unique.
- **Empty/garbage lines:** user can delete rows before Confirm; zero-qty rows skipped.

## Components / boundaries

| Unit | Responsibility | Depends on |
| --- | --- | --- |
| `invoice-parsers/*` (kept) | Deterministic text → `ParsedLine[]` | unpdf |
| `POST /api/inventory/import` | Parse + return lines + existing names + store file | parsers, db |
| `webllm-normalizer` (new, client) | Description + existing names → canonical name | WebLLM |
| Review screen (new, client) | Edit/merge/confirm | normalizer, server action |
| `confirmInventoryImport` server action (new) | Create/find items, append refs, post stock (tx, idempotent) | db |
| Vendor-bill flow (trimmed) | Manual entry + reference attachment | db |

## Testing

- **Parsers (existing):** unchanged; existing tests stay green.
- **Normalizer (unit):** pre-clean function is deterministic → unit-testable
  (SKU stripping, whitespace, casing). The WebLLM call itself is mocked in tests.
- **Grouping/commit (integration):** the worked example — two 10k + one 30k →
  `Resistor 10k = 2`, `Resistor 30k = 1`; ESP32 variants collapse to one item with
  multiple `mpn_refs`. Idempotency: re-confirm same import → no double stock.
- **Vendor bill (regression):** creating a bill posts **no** stock movements and
  creates **no** items; attachment path is saved.

## Out of scope (YAGNI)

- Embedding/vector similarity matching (exact normalized-name match + review is enough).
- A hand-maintained rules dictionary for component naming.
- Hosted-LLM fallback wiring (revisit only if a public Vercel deploy + non-capable
  import devices ever combine).
- Backfilling `normalized_name` for historical items.
