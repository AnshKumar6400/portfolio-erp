# Sales flow: explicit send, partial payments, auto-advance — plan

> Execute task-by-task. Steps use `- [ ]`.

**Goal:** Make document sending explicit, support partial advance payments with always-visible balance due, and auto-advance the document chain (accepted quotation → proforma → fully-paid → tax invoice), each step auto-sent.

**Date:** 2026-06-03

## Decisions (confirmed with owner)
1. **Explicit send.** Creating a quotation/proforma sends NO email; it's a draft. The customer is emailed only on an explicit "Send to customer" (status → `sent`). Auto-created docs (below) are auto-sent.
2. **Auto-advance + auto-send.** Customer accepting a quotation auto-creates a proforma and sends it (pay link). A proforma reaching full payment auto-creates a tax invoice and sends it.
3. **Partial advances.** Payments record an actual amount (online Razorpay where the customer can pay ≤ balance, or staff recording an offline payment via a modal). **Amount due is shown everywhere.** A proforma auto-converts to an invoice only when cumulative paid ≥ total.

## Key model notes
- **Paid amount is computed**, not stored: `SUM(app_customer_payment.amount) WHERE sales_doc_id = doc.id`. No schema change. Expose a `getPaidAmount(docId)` / batch `getPaidAmounts(docIds)` query and a `paidByDoc` map for lists.
- Statuses unchanged. A proforma with any recorded payment (partial or full) is `advance_received`. Full payment additionally triggers the invoice. The proforma row stays `advance_received` after conversion.
- Guard against double auto-conversion: before auto-creating a child, check no child already exists (`app_sales_doc.parentDocId = doc.id` of the target type).

---

## Phase A — Server: send refactor, payments, auto-advance

### Task A1: Move the customer email from creation to the explicit "sent" transition
**File:** `apps/web/src/server/actions/sales-docs.ts`
- [ ] In `createSalesDoc`, REMOVE the `notifyCustomerDocCreated` fire-and-forget block (the `void import('@/lib/notifications')...` at the end). Creation must not email. Keep the audit log + ERP enqueue.
- [ ] In `transitionStatus`, when `newStatus === 'sent'`, fire `notifyCustomerDocCreated` for the doc (build the same payload createSalesDoc used: docType, docNumber, docDate, validUntil, total, lines, notes, customer from `snap.primaryContact`, the docActionUrl/label — quotation → accept link, proforma → pay link). Load the doc's lines for the email. Keep the existing `notifyCustomerStatusChange` for the other notify statuses, but DROP `'sent'`-less duplication (sent now sends the full doc email, not a status-change email).
- [ ] Commit: `feat(sales): send customer email on explicit 'sent', not on creation`.

### Task A2: `getPaidAmount` query + expose balance
**File:** `apps/web/src/server/queries/sales-docs.ts`
- [ ] Add `getPaidAmount(docId: string, orgId: string): Promise<number>` = sum of `appCustomerPayment.amount` for that doc (scoped by orgId via the doc).
- [ ] Add `getPaidAmounts(docIds: string[], orgId): Promise<Map<string, number>>` for lists (one grouped query).
- [ ] Have `getSalesDocWithLines` (or the detail query) also return `paidAmount` (number) so detail pages can show Total/Paid/Due.
- [ ] Commit: `feat(sales): compute paid amount + balance due`.

### Task A3: `recordSalesDocPayment` action (manual payment) with full-payment auto-invoice
**File:** `apps/web/src/server/actions/sales-docs.ts`
- [ ] Add `recordSalesDocPayment(docId, input: { amount: number; paymentDate: string; method?: string; reference?: string }, options?)`:
  - requireRole(['ceo','accountant','sales']); resolve orgId.
  - Load doc (status, total, organizationId, type). Reject if cancelled/rejected.
  - Validate `amount > 0` and `amount <= (total - alreadyPaid)` (no overpay; surface a clear error).
  - Insert `appCustomerPayment` (orgId, organizationId, salesDocId, amount.toFixed(2), paymentDate, paymentMethod, currency 'INR').
  - If status is `draft`/`sent`/`accepted` → set `advance_received`.
  - Recompute paid; if `paid >= total` AND `type === 'proforma'` AND no child tax_invoice exists → call the internal convert+send (Task A4). 
  - Audit log `sales_doc.payment_recorded`. revalidate. Return `{ ok, paid, due }`.
- [ ] Add a Zod schema for the input in `server/schemas/sales-doc.ts` (`recordPaymentSchema`): amount positive number, paymentDate ISO, method optional, reference optional.
- [ ] Commit: `feat(sales): record manual/partial payments`.

### Task A4: Auto-advance helpers (accept → proforma, full pay → invoice), each auto-sent
**File:** `apps/web/src/server/actions/sales-docs.ts`
- [ ] Extract the existing `convertToProforma` / `convertToTaxInvoice` core into internal helpers that (a) create the child doc and (b) immediately mark it `sent` + fire `notifyCustomerDocCreated` (auto-send). Public `convertToProforma`/`convertToTaxInvoice` keep working (manual button still allowed) but now also auto-send the created doc.
- [ ] Add `autoConvertAcceptedQuotation(quotationId, orgId)`: if quotation `accepted` and no child proforma exists → create+send proforma. Idempotent.
- [ ] The full-payment branch in A3 (and verify-payment, Task B2) calls the invoice convert+send helper. Idempotent (skip if child invoice exists).
- [ ] Commit: `feat(sales): auto-advance accepted quotations and fully-paid proformas`.

### Task A5: Hook acceptance into auto-convert
**Files:** `apps/web/src/app/(app)/portal/customer/actions.ts`, `apps/web/src/app/api/doc-action/route.ts`
- [ ] In `acceptQuotation` (portal) and the doc-action accept path: after setting `accepted`, call `autoConvertAcceptedQuotation`. Best-effort (don't fail the accept if convert errors; log it).
- [ ] Commit: `feat(sales): accepting a quotation auto-creates its proforma`.

---

## Phase B — Online payment (Razorpay) partial + balance

### Task B1: create-order uses an amount (≤ balance)
**File:** `apps/web/src/app/api/pay/create-order/route.ts`
- [ ] Accept an optional `amount` in the body; clamp to `(total - paid)`; default to the full balance. Create the Razorpay order for that amount. Return the order + the balance for display.
- [ ] Commit: `feat(pay): create order for a chosen amount up to the balance`.

### Task B2: verify-payment records the actual amount + auto-invoice on full
**File:** `apps/web/src/app/api/pay/verify-payment/route.ts`
- [ ] Record the actual paid `amount` (from the verified order, not the full doc total). Set `advance_received`. Recompute paid; if `paid >= total` and type proforma and no child invoice → call the invoice convert+send helper (reuse Task A4; import server action). Keep idempotency (signature/order already recorded).
- [ ] Commit: `fix(pay): record actual amount; auto-create invoice on full payment`.

### Task B3: Pay page shows total / paid / due and an amount field
**File:** `apps/web/src/app/pay/PaymentPage.tsx` (+ `apps/web/src/app/pay/page.tsx` to pass paid/total)
- [ ] Show **Total**, **Paid so far**, **Amount due**. Add an amount input defaulting to the due amount (max = due). Pass that amount to create-order. After success, show updated due / "Paid in full".
- [ ] Commit: `feat(pay): show balance due and allow partial payment`.

---

## Phase C — UI: send relabel, payment modal, balance display

### Task C1: Payment modal + "Record Payment" button
**Files:** new `apps/web/src/components/sales/RecordPaymentModal.tsx`; `apps/web/src/app/(app)/sales/proformas/[id]/page.tsx`
- [ ] Build a client modal (Dialog) with amount (default = due, max = due), date (default today), method (select: bank_transfer/upi/cheque/cash/other), optional reference. Submits to a `recordSalesDocPayment` server-action adapter; on success `router.refresh()` + toast.
- [ ] On the proforma page, REPLACE "Mark Advance Received" with "Record Payment" (opens modal). Remove the binary full-assume action.
- [ ] Commit: `feat(sales): record-payment modal on proforma`.

### Task C2: Relabel/replace "Send to customer" semantics + remove redundancy
**Files:** quotation/proforma `[id]/page.tsx`
- [ ] Keep the "Send to customer" button (it now actually sends). Make it available in `draft` (and re-send in `sent`). Confirm the manual `convertToProforma`/`convertToTaxInvoice` buttons remain for manual override but note auto-advance handles the common path.
- [ ] Commit: `feat(sales): 'Send to customer' performs the real send`.

### Task C3: Show Total / Paid / Due across detail, lists, portal
**Files:** quotation/proforma/invoice `[id]/page.tsx` headers; `components/sales/SalesDocList.tsx`; `app/(app)/sales/proformas/page.tsx`; `app/(app)/portal/customer/page.tsx`
- [ ] Detail header: show **Total · Paid · Due** for proformas (and invoices if partially paid). 
- [ ] Proforma list + customer portal proformas/invoices: add a **Due** indicator (₹ due, or "Paid in full"). Use `getPaidAmounts` batch.
- [ ] Commit: `feat(sales): surface amount due on detail, lists, and portal`.

---

## Phase D — Verification
- [ ] `pnpm typecheck`, `pnpm test`, `pnpm build` all green.
- [ ] Manual sanity (after `db:push`/deploy): create quotation (no email) → Send (email) → accept (proforma auto-created+sent) → record partial payment (due shows) → pay remainder (invoice auto-created+sent).

## Success criteria
- Creating a doc never emails; "Send to customer" does.
- Accepting a quotation produces a sent proforma automatically.
- Partial payments are recorded with real amounts; **amount due is visible** on the doc, lists, portal, and pay page.
- Reaching full payment on a proforma produces a sent tax invoice automatically.
