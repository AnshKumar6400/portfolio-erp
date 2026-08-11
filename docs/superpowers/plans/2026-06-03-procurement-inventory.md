# Procurement rework + Inventory + AI invoice import — plan

> Execute task-by-task. Steps use `- [ ]`.

**Date:** 2026-06-03

## Decisions (confirmed with owner)
1. **Keep PO + Vendor Bills** (manual entry stays).
2. **PO is quantity-only** — no unit price/amount on a PO. You record vendor + items + quantities (+ optional notes/expected delivery). **Drop the amount-based >₹50k auto-approval** (a price-less PO has no amount). No manual approval gate unless asked later.
3. **Pull PO → Vendor Bill** — a button on the PO opens a new Vendor Bill prefilled with the PO's vendor + line items + quantities; **rates/amounts are blank** and filled on the bill. The bill links back via `poId`.
4. **Vendor Bill creation has 3 sources:** (a) manual, (b) pull-from-PO, (c) **import a PDF invoice** (AI extraction + review).
5. **AI PDF reader** — upload an invoice PDF; an AI model returns structured data (supplier, invoice no, date, currency, line items, taxable/GST/total); a **review-and-correct screen** is mandatory before saving. Provider-agnostic via env config; works for any vendor layout. Until a key is configured, PDF upload falls back to "attach + manual."
6. **Inventory = stock on hand.** A stock-movement ledger; posting a vendor bill **adds** stock for its lines that map to an Item; manual adjustments and (where an item is linked) sales **subtract**. An **Inventory** page shows on-hand per item + movement history.

## Infra notes
- **PDF storage (self-hosted, Docker):** store uploaded invoice files on a mounted volume `/app/uploads` (add `./uploads:/app/uploads` to docker-compose) and keep the relative path + original filename in the DB. (Avoid bloating Postgres with binaries.)
- **AI provider:** add env `AI_API_KEY`, `AI_BASE_URL` (OpenAI-compatible, default `https://api.openai.com/v1`), `AI_MODEL` (default a vision-capable model). The existing HF integration is OpenAI-compatible, so the HF router can be used too. Extraction is server-side only; the key is never exposed to the client.
- **Testability:** the AI + storage paths can't be fully exercised in this dev environment (no key, no rendering). Build with a mandatory human review step so partial/edited extraction is always safe; verify typecheck/build/tests here; full extraction is validated on the deployed server with a real key + the sample PDFs in `docs/PDFS`.

---

## Phase 1 — PO quantity-only + drop approval

### Task 1.1 — PO schema/action: make price optional, stop computing totals/approval
**Files:** `apps/web/src/server/schemas/purchase-order.ts`, `apps/web/src/server/actions/purchase-orders.ts`, `apps/web/src/db/schema.ts` (only if a NOT NULL blocks it).
- [ ] In `purchaseOrderInputSchema`, make line `unitRate` **optional** (and drop any line-amount requirements). Lines require item/description + HSN + `qty`; price is not entered.
- [ ] In `createPurchaseOrder`: stop computing GST/totals from price (store `0`/null for subtotal/cgst/sgst/igst/total, or whatever the columns require — they're decimals defaulting to '0', so set '0'). **Remove the `APPROVAL_THRESHOLD` / `needsApproval` / `appApproval` creation + the CEO push.** A PO is created directly (status `draft`/`sent`). Keep the supplier snapshot, doc number, lines (qty), expected delivery, notes.
- [ ] `app_purchase_order_line.unitRate`/`taxableValue`/`lineTotal` are decimals — store `'0'` when no price. (No schema migration needed.)
- [ ] Commit: `feat(po): purchase orders are quantity-only; drop amount-based approval`.

### Task 1.2 — PO form: remove price/amount fields
**Files:** `apps/web/src/app/(app)/purchase-orders/new/_POForm.tsx`, PO detail page, PO list/query.
- [ ] Remove the Rate / GST-amount / line-total columns from the PO form; keep Item (ItemLookup still autofills description/HSN), Qty, and remove price. Show no money totals on the PO.
- [ ] PO detail + list: remove amount columns; show quantities. Remove any "pending approval" UI.
- [ ] Commit: `feat(po): quantity-only PO form and views`.

---

## Phase 2 — Pull PO → Vendor Bill

### Task 2.1 — "Create Vendor Bill from PO"
**Files:** PO detail page, `apps/web/src/app/(app)/vendor-bills/new/page.tsx` + `_VendorBillForm.tsx`, `apps/web/src/server/actions/vendor-bills.ts`.
- [ ] Add a **"Create Vendor Bill"** button on the PO detail page (when status sent/received) → navigates to `/vendor-bills/new?fromPo=<poId>`.
- [ ] `new/page.tsx`: if `fromPo` is present, load the PO (`getPurchaseOrder`) and pass its supplier + lines (item, description, HSN, qty; **rate blank**) + `poId` as `defaultValues` to `VendorBillForm`.
- [ ] `VendorBillForm`: accept `defaultValues` (supplier + lines + poId); user fills the rates/amounts and the bill number + dates; on save, persist `poId` link.
- [ ] Commit: `feat(vendor-bill): create a bill prefilled from a purchase order`.

---

## Phase 3 — Inventory (stock on hand)

### Task 3.1 — Stock ledger schema
**Files:** `apps/web/src/db/schema.ts` + a migration (idempotent, applied via the same node-runner pattern used for the org migration).
- [ ] Add enum `app_stock_movement_kind` = `['purchase','sale','adjustment','opening','build_consume']`.
- [ ] Add table `app_stock_movement`: `id`, `org_id`→app_org, `item_id`→app_item, `qty` numeric(14,3) (signed: + in / − out), `kind` enum, `unit_cost` numeric(14,2) null, `ref_type` varchar(32) null, `ref_id` uuid null, `note` text null, `created_by`→user null, `created_at`. Index on `(org_id, item_id)`.
- [ ] Commit + write the migration SQL file; apply on the server via `pnpm db:push` (or the node apply-runner).

### Task 3.2 — Stock queries + adjust action
**Files:** new `apps/web/src/server/queries/inventory.ts`, `apps/web/src/server/actions/inventory.ts`.
- [ ] `getStockOnHand(orgId)` → per-item `SUM(qty)` joined to `app_item` (code, name, hsn); `getStockMovements(itemId, orgId)`.
- [ ] `recordStockAdjustment(itemId, qty, note)` action (auth ceo/accountant/engineer) → inserts a `kind:'adjustment'` movement.
- [ ] Commit.

### Task 3.3 — Stock-in on vendor bill post
**Files:** `apps/web/src/server/actions/vendor-bills.ts`.
- [ ] When a vendor bill is **submitted/posted**, for each line with a linked `itemId`, insert a `purchase` movement (+qty, unit_cost = line rate, ref_type `vendor_bill`, ref_id billId). Idempotent (don't double-post if already posted). 
- [ ] Commit.

### Task 3.4 — Inventory page + nav
**Files:** new `apps/web/src/app/(app)/inventory/page.tsx` (+ `[itemId]` history), `components/layout/SidebarNavLinks.tsx`.
- [ ] Add **Inventory** to the sidebar (roles: FULL). Page: table of items with on-hand qty (red when ≤ 0), a "Record adjustment" action, and per-item movement history.
- [ ] Commit.

> NOTE (scope): sale/​build stock-OUT — sales-doc lines are mostly free-text (no itemId), and BOM consumption is a larger flow. This phase wires **purchase-in + manual adjustments + the view**, plus sale-out *only where a sales line has a linked itemId*. Full BOM/build consumption is a documented follow-up, not in this phase.

---

## Phase 4 — PDF invoice import (Vendor Bill) — deterministic parsers FIRST, AI fallback

> **Revised approach (owner):** On upload, **detect the vendor by a signature string** and run a **deterministic text parser** for known formats (NO AI): **Mouser** (`mouser.in`), **DigiKey** (`digikey.in`), **Evelta** (`evelta.com` / GSTIN `27AADCE2693R1ZX`), **Robu/Macfos** (`robu.in` / `MACFOS LIMITED`). Only **fall back to the AI reader** when no signature matches (scanned doc / screenshot / untemplated vendor). Both paths end in the same review-and-save screen. Deterministic parsers are unit-tested against the 4 fixtures in `docs/PDFS`. Text is extracted with `unpdf` (already added).
>
> Line patterns observed (see `docs/PDFS`):
> - **Mouser:** `<n> <mouserPart> MFG Part No: <mfg> <desc> HS:<hsn> ECCN:.. COO:<c> <qtyOrd> <qtyShip> <qtyPend> <unitPrice> <extPrice>` (multi-page; totals at end; US export so GST often handled at customs).
> - **DigiKey:** `<n> <ord> <can> <shp> PART: <pn> MFG : <mfg> / <mfgPart> DESC: <desc> <unitPrice> <amount> COO/ECCN/HTSUS…`.
> - **Evelta:** `<n> <name> SKU : <sku> HSN/SAC: <code> <qty> Pcs <rate> <igst%>% <igstAmt> <amount>`; totals: Sub Total / Discount / Total Taxable / IGST / Rounding / Total; has IRN.
> - **Robu:** `<n> [<sku>] <desc> <hsn> ₹ <rate> <qty> ₹ <disc> ₹ <amount> ₹ <igstAmt> (<igst%>%) <discAmt> ₹ <total>`; Subtotal/Taxes/Total at end.

### Task 4.0 — Vendor detection + deterministic parsers (primary path)
**Files:** new `apps/web/src/server/invoice-parsers/{index,mouser,digikey,evelta,robu}.ts`; tests `apps/web/tests/unit/invoice-parsers/*.test.ts` using `docs/PDFS` fixtures.
- [ ] `extractPdfText(bytes)` via `unpdf`; `detectVendor(text)`; per-vendor `parse(text) → ParsedInvoice` = `{ supplierName, supplierGstin?, invoiceNumber, invoiceDate, currency, lines:[{description, hsnSac, qty, unitRate, gstRate?}], subtotal?, tax?, total }`.
- [ ] Unit-test each parser against its sample (assert invoice number, ≥2 line items, and the total).
- [ ] Commit: `feat(invoice-import): deterministic parsers for Mouser/DigiKey/Evelta/Robu`.

### Task 4.1 — Upload + storage
**Files:** vendor-bill new page/form, an upload API route, docker-compose volume.
- [ ] Add an **"Import from PDF"** option on the vendor-bill flow: a file input that uploads the PDF to a server route which saves it under `/app/uploads/invoices/<uuid>.pdf` and returns a reference. Add `./uploads:/app/uploads` to `docker-compose.yml`.
- [ ] Commit.

### Task 4.2 — AI extraction endpoint
**Files:** new `apps/web/src/server/ai/extract-invoice.ts`, env additions in `lib/env.ts`.
- [ ] Add env `AI_API_KEY?`, `AI_BASE_URL` (default OpenAI), `AI_MODEL` (default vision model). Build `extractInvoice(filePathOrText)` → calls the OpenAI-compatible chat/vision API with a strict JSON schema: `{ supplierName, supplierGstin, invoiceNumber, invoiceDate, currency, lines: [{description, hsnSac, qty, unitRate, gstRate}], subtotal, tax, total }`. Extract PDF text first (a lightweight pdf-text lib) and/or pass page images for vision. If no `AI_API_KEY`, return a clear "AI not configured" result so the UI falls back to manual.
- [ ] Commit.

### Task 4.3 — Review & save screen
**Files:** vendor-bill import flow UI.
- [ ] After extraction, show the parsed fields in the **editable VendorBillForm** (prefilled, with the PDF attached + a link to view it). The user reviews/corrects, picks/creates the matching vendor (match by name/GSTIN; offer "create new vendor" if no match), and saves. Saving posts the bill (and Phase 3 stock-in fires).
- [ ] Commit.

### Task 4.4 — Manual "New vendor" + "New bill" remain
- [ ] Confirm the Organizations(vendor) "New" and Vendor Bill "New (manual)" paths are intact alongside import. (Likely no change.)

---

## Phase 5 — Verification
- [ ] `pnpm typecheck`, `pnpm test`, `pnpm build` green after each phase.
- [ ] Manual (server): create a qty-only PO → pull to bill → add amounts → post → stock increases → import a `docs/PDFS` invoice with a real AI key → review → save → stock increases.

## Success criteria
- POs capture quantity only; no approval gate; can be pulled into a bill.
- Vendor bills can be made manually, from a PO, or by importing a PDF (AI-extracted, reviewed).
- Inventory shows real on-hand quantities driven by posted bills + adjustments.
