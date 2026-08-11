# Invoice numbering format + PDF fixes — design

**Date:** 2026-06-15
**Status:** Implemented on branch `feat/invoice-format-and-fixes` (pending build/migration/deploy + verification)

## Implementation notes
- `app_document_sequence` gained `client_id` (uuid, NOT NULL, default all-zero) and `period_month` (int, NOT NULL, default 0); PK is now `(org_id, doc_type, fy, client_id, period_month)`. Non client-scoped types (purchase_order etc.) use the sentinels and keep the legacy `PREFIX/FY/SEQ` format. DDL in migration `0011_doc_sequence_client_month.sql`.
- Renumber is a one-time script: `apps/web/src/db/scripts/renumber-sales-docs.ts` (supports `--dry-run`; backs up old numbers to the audit log).
- The `packages/gst/invoice-numbering` validators are NOT used by the app at runtime, so they were left unchanged (optional follow-up).
- Settings → Document numbering: manual "edit a series" is now scoped to the sentinel (non client-scoped) row to avoid mass-overwriting per-client counters; the listing shows Client/Month columns.

## Summary

Five changes to the sales-document / invoice subsystem:

1. New document-number format `RC/UB/26/Jun/001` (prefix / client initials / 2-digit FY / 3-letter month / per-client-per-month sequence) — applied to **all sales doc types**.
2. Fix the line-item "Amount" column (currently tax-inclusive, inconsistent with the totals block).
3. Verify GST calculation (no change — already correct).
4. Make date/number labels doc-type aware: tax invoice shows "Invoice No / Invoice Date" instead of "Offer No / Offer Date".
5. Fix client billing-address rendering on the PDF (state name and line2 never appear today).

Plus a one-time migration to **renumber existing sales documents** into the new format.

---

## 1. Document number format

### Format
```
<PREFIX>/<INITIALS>/<FY2>/<MON>/<SEQ>
e.g. RC/UB/26/Jun/001
```

| Part      | Source                                                            | Rule |
|-----------|-------------------------------------------------------------------|------|
| PREFIX    | Existing `DOC_TYPE_PREFIX` (RC, QT, PI, CN, DN)                    | unchanged |
| INITIALS  | Client (organization) name                                        | First letter of first two words, uppercased, A–Z only. Single-word name → first two letters. **Exactly 2 chars** (padded with 'X' if needed). |
| FY2       | Invoice date → Indian FY start year, 2 digits                     | `2026-27` → `26` |
| MON       | Invoice date month                                                | 3-letter English month: `Jan`…`Dec` |
| SEQ       | Per (org, doc_type, client, FY, month) counter                    | zero-padded to **3** digits (`001`); widens beyond 3 only if >999 in a month |

### 16-char compliance (CGST Rule 46(b))
Fixed scaffolding `RC/` + `/26/Jun/001` = 14 chars, leaving 2 for initials → **16 chars exactly**. Initials are therefore capped at 2. Verified for all current prefixes (max prefix length is 3: "RCT"/"PI" are ≤3; with a 3-char prefix the total is 17, so **for any doc type whose prefix is 3 chars we use 1-char-padded scaffolding** — see Open decisions; current sales doc prefixes RC/QT/PI/CN/DN are all 2 chars → safe).

### Sequence scope & storage
`app_document_sequence` currently keys on `(org_id, doc_type, fy)`. Extend:

- Add columns: `client_id uuid NULL`, `period_month smallint NULL` (1–12).
- New primary key: `(org_id, doc_type, fy, client_id, period_month)`.
- Existing/other counters that don't use the new scheme keep these NULL.

`allocateDocumentNumber` gains inputs: `clientId`, `clientName` (to derive initials), and uses `on` (invoice date, already present) for FY + month. The atomic `SELECT … FOR UPDATE` / insert-or-increment logic is unchanged apart from the wider key.

### Helpers
- `document-sequence.ts`: replace `formatDocNumber` with the new format; add `deriveClientInitials(name)` and `monthAbbr(date)`.
- `packages/gst/invoice-numbering` (`next.ts`, `parse.ts`): widen regex/validation to accept `PREFIX/INITIALS/FY2/MON/SEQ`; keep the 16-char guard. (These are pure helpers; confirm runtime usage and update tests.)

---

## 2. Line "Amount" column fix

`ItemRow` is rendered with `lineTotal={l.lineTotal}` ([sales-doc.tsx:349]). `lineTotal` is **tax-inclusive** (`taxableValue + gst`). The totals block shows Basic Value (pre-tax) + CGST/SGST/IGST = Total, so the column visually double-counts tax.

**Fix:** pass `taxableValue` (pre-tax, qty × rate) to the Amount column. Then the column sums to Basic Value, and Basic Value + GST = Total is consistent.

**Also (done):** HSN/SAC promoted from a sub-line under the description to its own column. Line table is now No. / Description / HSN/SAC / Qty / Rate / Amount (6 columns).

---

## 3. GST values

`sales-doc-calc.ts` reviewed: intra-state CGST/SGST half-split with paise-accurate remainder handling, inter-state IGST, export/SEZ zero-rating, and document-total re-rounding are all correct. **No change.** (Optional future: per-line GST-rate column — out of scope unless requested.)

---

## 4. Doc-type-aware labels

`offerBlock` hardcodes "Offer No / Offer Date" ([sales-doc.tsx:272-279]). Make labels depend on `docType`:

| docType      | No. label   | Date label   |
|--------------|-------------|--------------|
| tax_invoice  | Invoice No  | Invoice Date |
| proforma     | Proforma No | Date         |
| quotation    | Offer No    | Offer Date   |

"Revision No/Date", "Enq. Ref", "Valid Until" unchanged.

---

## 5. Client address rendering fix

`addrStr` ([sales-doc.tsx:61-65]) reads `a.state` (full state name) and omits `a.line2`. The customer address schema ([customer.ts:12-19]) stores `line1, line2?, city, stateCode, pincode, country` — **no `state` field** — so the state segment is always blank.

**Fix:** rewrite `addrStr` to use the real fields: `line1`, `line2`, `city`, derive state **name** from `stateCode` via a GST state-code map (fallback to the code), `pincode`. Produces e.g. `Plot 12, Banjara Hills, Hyderabad, Telangana (36), 500034`.

---

## 6. Renumber existing documents (one-time migration)

A deliberately-run script (not an auto-migration):

1. Snapshot each doc's current `docNumber` into the audit log (`sales_doc.renumbered`, before/after) for reversibility.
2. Group existing `app_sales_doc` rows by `(doc_type, organization_id, fy, month-of-docDate)`; order by `docDate` then `createdAt`; assign `001, 002, …`.
3. Rewrite `docNumber` (and `fy` if needed) to the new format.
4. Rebuild `app_document_sequence` rows so future `allocateDocumentNumber` continues from the correct `next_seq` per group.

Runs inside a transaction; logs a summary. **Note:** renumbering issued tax invoices is legally sensitive — acceptable here only because the data is pre-production/demo.

---

## Affected files

- `apps/web/src/server/document-sequence.ts` — format, initials/month helpers, wider allocation key.
- `apps/web/src/db/schema.ts` — `app_document_sequence` columns + PK; Drizzle migration.
- `apps/web/src/server/actions/sales-docs.ts` — pass `clientId`/`clientName` to allocator.
- `apps/web/src/lib/pdf/sales-doc.tsx` — Amount column, doc-type labels, `addrStr`.
- `packages/gst/src/invoice-numbering/{next,parse}.ts` (+ tests) — accept new format.
- New: `apps/web/src/db/scripts/renumber-sales-docs.ts` (one-time).
- Unit tests for: initials derivation, month/FY, format length ≤16, per-client-per-month allocation, `addrStr`, amount-column total reconciliation.

## Open decisions (carry into plan)

- 3-char prefixes (e.g. future "RCT" receipts) exceed 16 chars with 2-char initials. Current sales-doc prefixes are all 2 chars, so safe now; flag if a 3-char prefix is added.
- State-code→name map: add a small lookup (all 37 GST state codes) in a shared util.

## Testing strategy

- Pure-function unit tests (initials, month, FY2, length guard, parse round-trip).
- Allocation concurrency test (two docs, same client+month → 001, 002).
- PDF snapshot/manual check: Amount column sums to Basic Value; Invoice Date label; full address renders.
- Renumber script: dry-run count + idempotency on a seeded DB copy.
