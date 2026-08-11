# SPRINT_04 — Weeks 7–8: Purchase Cycle + GSTR-2B Reconciliation + Payments

| Field | Value |
|---|---|
| **Sprint** | 04 |
| **Duration** | 2 weeks (2026-06-29 → 2026-07-10) |
| **Theme** | Buy side: PO → GRN → Vendor Bill + GSTR-2B reco + payments + Kotak CSV import |
| **Daily budget** | ~2 hrs Aditya + AI agents |
| **Prev sprint** | [SPRINT_03](SPRINT_03.md) |
| **Next sprint** | [SPRINT_05](SPRINT_05.md) |
| **Key ADRs** | [ADR-006](../adrs/ADR-006-shared-postgres.md) · [ADR-008](../adrs/ADR-008-zod-at-boundaries.md) · [ADR-010](../adrs/ADR-010-append-only-audit-log.md) |

---

## Goals

By end of week 8:

- [ ] Purchase Order: create PO linked to vendor, line items from item master, send to vendor via email, approval workflow for POs > ₹50,000.
- [ ] Goods Receipt Note: receive goods against a PO; trigger ERPNext stock entry; partial receipts supported.
- [ ] Vendor Bill: create bill against a GRN; GST ITC fields; TDS auto-deduction at vendor's configured section rate.
- [ ] GSTR-2B fetch: pull GSTR-2B JSON via `india_compliance`; match against vendor bills; surface mismatches; no ITC auto-claimed — human sign-off required.
- [ ] Outbound payments: record payment against vendor bill; TDS deduction shown separately.
- [ ] Kotak bank statement CSV import: parse Kotak CSV format; auto-match to invoices/payments; surface unmatched rows.
- [ ] CEO dashboard cash position tile: bank balance from last import, outstanding receivables, outstanding payables.

---

## User Stories

### US-14 — Purchase Order

**As the accountant or CEO**, I want to create and send purchase orders to vendors so procurement is tracked from commitment.

**Acceptance criteria:**
- Create/edit at `/app/purchase/orders/new`.
- Fields: vendor (lookup from master), PO date (default today), expected delivery date, delivery address (Caropet registered address default), line items (item, description override, qty, unit rate, GST rate), terms and conditions, notes.
- Document number: `PO/2026-27/NNNN` — atomic allocation from `app_document_sequence`.
- POs ≤ ₹50,000: auto-approved on save.
- POs > ₹50,000: status = `Pending Approval`; CEO notified via email magic-link (PWA push added in SPRINT_05).
- Approved PO: PDF on letterhead (PURCHASE ORDER ribbon) emailed to vendor via Resend.
- Synced to ERPNext `Purchase Order` via Frappe REST.
- Audit log events: `po_created`, `po_approved`, `po_sent`.

### US-15 — Goods Receipt Note

**As the accountant**, I want to record receipt of goods against a PO so stock and payables are updated correctly.

**Acceptance criteria:**
- Create GRN at `/app/purchase/grn/new` → select approved PO → line items pre-filled with ordered qty; received qty editable per line (partial receipts allowed).
- GRN number: `GRN/2026-27/NNNN` via `app_document_sequence` (add GRN doc type to sequence table).
- On GRN save: ERPNext `Purchase Receipt` created via Frappe REST → stock entry triggered in ERPNext for stock items.
- Partial receipt: PO status → `Partially Received`; remaining open qty shown on PO.
- Full receipt: PO status → `Received`.
- Audit log event: `grn_created`.

### US-16 — Vendor Bill

**As the accountant**, I want to enter vendor bills against GRNs so payables and ITC are tracked correctly.

**Acceptance criteria:**
- Create at `/app/purchase/bills/new` → select GRN(s) → line items pre-filled.
- Fields: vendor invoice number (required, must match vendor's physical invoice), vendor invoice date, line items, IGST/CGST/SGST amounts (editable — vendor invoice may differ from PO), ITC eligibility per line (`eligible` / `blocked` / `exempt`).
- TDS auto-deduction: read vendor's TDS section default from vendor master; apply rate from `company.json` `compliance.tdsRates`; display TDS amount in payment summary. Net payable = gross − TDS.
- Synced to ERPNext `Purchase Invoice` via Frappe REST; ERPNext handles payables journal.
- Status: `Draft` → `Submitted` → `Paid` / `Partially Paid`.
- Audit log events: `vendor_bill_created`, `vendor_bill_submitted`.

### US-17 — GSTR-2B Reconciliation

**As the accountant**, I want to reconcile vendor bills against GSTR-2B data so I only claim verified ITC.

**Acceptance criteria:**
- "Fetch GSTR-2B" button triggers `india_compliance` GSTR-2B fetch from GSTN (Frappe Cloud env holds GSTN portal credentials).
- Fetched JSON validated by Zod `Gstr2bSchema` per [ADR-008](../adrs/ADR-008-zod-at-boundaries.md).
- Matching logic per bill: vendor GSTIN + vendor invoice number + invoice date ± 1 day + taxable amount within ₹1.
- Match statuses:

  | Status | Meaning | Action |
  |---|---|---|
  | `Matched` | Found in GSTR-2B, amounts agree | Accountant clicks "Accept ITC" |
  | `Mismatch` | Found but amounts differ | Show diff; accountant must review and decide |
  | `Missing in 2B` | Bill entered, not in GSTR-2B | Do NOT claim ITC; flag for follow-up with vendor |
  | `In 2B, not in books` | In GSTR-2B but no bill entered | Prompt to create bill |

- No ITC auto-claimed. Each "Accept ITC" click logged in `app_audit_log` with `before_json`/`after_json`.
- GSTR-2B fetch event logged: `gstr2b_fetched` with fetch timestamp and summary counts.

### US-18 — Outbound Payments

**As the accountant**, I want to record vendor payments with TDS deduction so payables are cleared and TDS liability tracked.

**Acceptance criteria:**
- Create at `/app/purchase/payments/new` → select vendor bill(s) → pre-fill net payable (gross − TDS).
- TDS amount shown separately with section reference (e.g., "TDS u/s 194J @ 10% = ₹10,000").
- Payment method: bank transfer (default) or cheque.
- Synced to ERPNext `Payment Entry` via Frappe REST.
- TDS certificate reference field (fill in after quarterly 26Q filing).
- Audit log event: `payment_recorded`.

### US-19 — Kotak Bank Statement CSV Import

**As the accountant**, I want to import Kotak bank statements so transactions can be auto-matched to invoices and payments.

**Acceptance criteria:**
- Upload CSV at `/app/banking/import`; file validated by Zod `KotakCsvRowSchema`.
- Kotak CSV columns (header-mapped, not index-based): `Date` (`DD-MM-YYYY`), `Description` (`VARCHAR`), `Debit` (string, may be empty), `Credit` (string, may be empty), `Balance` (string).
- Each parsed row stored in `app_bank_transaction`: `(org_id, bank_account_ifsc, txn_date DATE, description VARCHAR, debit NUMERIC(14,2), credit NUMERIC(14,2), balance NUMERIC(14,2), match_status VARCHAR, matched_entity_type VARCHAR, matched_entity_id VARCHAR)`.
- Auto-match: credit rows → outstanding sales invoices by amount ± ₹1; debit rows → recorded payments by amount ± ₹1.
- Unmatched rows: reconciliation table with "Tag as: Invoice / Payment / Bank Charge / Salary / Other" dropdown.
- CEO dashboard cash position tile: balance = last imported row's `balance`; date = last imported row's `txn_date`.

---

## Per-Day Breakdown

### Week 7

| Day | Date | Aditya (~30 min) | AI agents |
|---|---|---|---|
| Mon | 2026-06-29 | Enter a test PO for a real vendor; verify amount threshold logic | Build PO create/edit; `PO/2026-27/NNNN` sequence; ERPNext `Purchase Order` create; auto-approve ≤₹50k |
| Tue | 2026-06-30 | Approve the test PO via email magic link; confirm PDF sent to vendor email | PO approval workflow: `Pending Approval` status; email magic-link approve/reject; PDF generation + Resend |
| Wed | 2026-07-01 | Create GRN against the PO with partial qty; confirm ERPNext stock entry | Build GRN create; partial receipt; ERPNext `Purchase Receipt` via Frappe REST |
| Thu | 2026-07-02 | Enter vendor bill against the GRN; verify TDS deduction shown | Build vendor bill create; TDS deduction from vendor master + `company.json` rates; ERPNext `Purchase Invoice` |
| Fri | 2026-07-03 | — | Vitest: TDS calc tests (194C individual 1%, 194C others 2%, 194J professional 10%, 194J technical 2%, 194Q 0.1%); `KotakCsvRowSchema` parsing |

### Week 8

| Day | Date | Aditya (~30 min) | AI agents |
|---|---|---|---|
| Mon | 2026-07-06 | Fetch GSTR-2B for last completed month; review reconciliation results | GSTR-2B fetch button; `Gstr2bSchema` Zod validation; match logic; Accept ITC action + audit log |
| Tue | 2026-07-07 | Record test outbound payment; verify TDS amount and net payable | Payment record page; ERPNext `Payment Entry`; audit log `payment_recorded` |
| Wed | 2026-07-08 | Import a real Kotak bank statement CSV; verify auto-matched rows | CSV upload; `KotakCsvRowSchema` parser; `app_bank_transaction` table; auto-match logic |
| Thu | 2026-07-09 | Tag 3 unmatched rows manually; verify CEO dashboard cash tile updates | Unmatched transaction tagger; CEO dashboard cash position tile |
| Fri | 2026-07-10 | Self-demo (see script); Loom; `docs/demos/sprint-04.md` | Fix demo-blocking bugs; Playwright E2E: PO → GRN → Vendor Bill → Payment |

---

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| GSTN GSTR-2B API requires separate GSTN portal credentials from IRP | Medium | Medium | Store in Frappe Cloud env separately; document in [secret-rotation runbook](../runbooks/secret-rotation.md) |
| Kotak CSV column order or header names differ between portal versions | Medium | Medium | Map by header name (not column index); test with 3+ months of historical statements before sprint |
| TDS rate changed by budget mid-FY | Low | Medium | All rates in `company.json` `compliance.tdsRates`; never hard-coded; update config and redeploy |
| MSME 45-day payment rule breach for an MSME vendor | Low | Medium | Payables ageing view: MSME vendor bills > 30 days in orange; > 45 days in red with alert |
| ERPNext `Purchase Receipt` fails for service items (SAC-coded, non-stock) | Low | Low | Service items must have `is_stock_item = false` in ERPNext — verify during item master entry in SPRINT_01 |

---

## Demo Script — Friday 2026-07-10

1. `/app/purchase/orders/new` → select real vendor → add 2 line items with total > ₹50,000 → Save → status `Pending Approval`; check `aditya@rapidcircuitry.com` inbox for approval email with magic-link button.
2. Click "Approve" in email → PO status → `Approved`; PDF generated; vendor email sent — show sent email in Resend dashboard.
3. Create GRN against that PO → receive partial qty → confirm ERPNext `Purchase Receipt` in Frappe Desk; PO status = `Partially Received`.
4. Create vendor bill against GRN → TDS section 194J @ 10% auto-shown → gross ₹1,00,000 → TDS ₹10,000 → net payable ₹90,000.
5. "Fetch GSTR-2B" → show reconciliation table with Matched / Missing rows → click "Accept ITC" on a matched row → show `app_audit_log` entry.
6. Upload Kotak bank statement CSV → show auto-matched credit rows (green) → tag one unmatched debit as "Bank Charge" → CEO dashboard cash tile updates with correct balance and date.
7. Record Loom; paste link in `docs/demos/sprint-04.md`.
