# Accounting modules & Expense Management (research + design)

> **Status:** research-backed plan. Phased + migration-first.
> **Goal:** move `/finance` from strong *cash & working-capital* visibility toward
> **end-to-end accounting**, and ship an **Expensify-style Expense Management**
> module (employee reimbursements + petty-cash hand bills with receipt proof and
> GST-ITC capture) — tuned for an Indian EMS/PCB/IoT SME (INR, GST, Apr–Mar FY).

## 0. Where we are
`/finance` already has: P&L, cash flow, working capital (DSO/DPO/DIO/CCC), GST
summary, 13-week cash forecast, project/customer profitability, budget-vs-actual,
scenario/break-even, an indicative balance sheet, bank-statement import, AR/AP
ageing. The `app_expense` table exists but had **no UI** and was minimal.

## 1. Accounting-module roadmap for end-to-end insight (research synthesis)

Prioritised by *insight gain × feasibility* for this firm. (S/M/L = build size.)

| # | Module | Size | Why it matters |
|---|---|---|---|
| 1 | **Expense Management** (this PR) — reimbursements + petty cash, receipts, GST-ITC | M | Explicitly requested; unlocks true opex by category + recovers input credit |
| 2 | **General Ledger / Chart of Accounts / Trial Balance** | M | Double-entry backbone; makes P&L/BS audit-credible (every txn nets to ₹0) |
| 3 | **Audit trail & drill-down** | S | Statement line → GL → journal → source doc; required for 44AB / GST audit |
| 4 | **Financial ratios & KPI dashboard** | S–M | Liquidity / profitability / leverage / efficiency — turns numbers into health |
| 5 | **Fixed assets & depreciation** (Schedule II WDV) | M | Test gear/machinery are 15–30% of the BS; correct book value + ROA |
| 6 | **Job/project costing & WIP** | L | EMS/PCB fixed-price work — real-time contract margin, better quoting |
| 7 | **AR dunning + statements / AP early-pay discounts** | S–M | Faster collection (2–5% uplift), capture 2/10-net-30 discounts |
| 8 | **GST GSTR-1 / 3B / 2B reconciliation + e-invoice/IRN** | M–L | Compliance risk; 2B mismatch blocks ITC; e-invoice mandatory ≥ ₹5 Cr |
| 9 | **TDS (194C/194J) + Form 16A / 26AS reconciliation** | S–M | 1%/mo interest on misses; 26AS mismatch inflates tax |
| 10 | **Accruals/deferrals + journal automation** | M | P&L reflects economics, not just cash; faster close |
| 11 | **Multi-currency + FX gain/loss** | M | Only if exports/USD-EUR suppliers material |

**Sequencing:** Expense Mgmt (now) → GL + trial balance + audit trail → ratios/KPIs
→ fixed assets → job costing/WIP → GST GSTR automation → TDS. Each lands as an
independent, migration-first, `safe()`-resilient PR, like the FP&A epic.

Sources: NetSuite/CFI double-entry & financial-KPI guides; Microsoft Dynamics &
NetSuite fixed-assets; Bizowie/Deltek job-costing & WIP; ClearTax GSTR-2B/3B,
Section 17(5), Section 40A(3), 194C/194J; Terra-Insight e-invoice/TDS recon;
Zoho India FY-end. (Full URL list in the research appendix of PR #66.)

## 2. Expense Management — design (this PR)

### 2.1 Two flows, one table
- **Employee reimbursement** — staff pay out of pocket, attach a receipt, submit
  → finance approves → finance marks **reimbursed** (with payment ref). Statuses:
  `draft → submitted → approved → reimbursed` (or `rejected`).
- **Petty cash / hand bill** — small cash already disbursed from the float; a
  photo of the **hand bill (kachha)** is logged for the record. `kind='petty_cash'`,
  usually `reimbursable=false`. Same approval, no payout.

Both live in the existing `app_expense` (one row = one expense line), **extended
additively** (migration `0027`) — so the finance/cash-forecast/balance-sheet
queries that already read `app_expense.amount/status/created_at` keep working.

### 2.2 New columns on `app_expense` (additive, idempotent)
`org_id`, `kind`, `category`, `expense_date`, `merchant`, `gstin`, `gst_amount`,
`itc_eligible`, `is_tax_invoice`, `payment_method`, `billable`, `approver_id`,
`decided_at`, `decision_note`, `paid_at`, `payment_ref`. The single `receipt_url`
holds the uploaded proof (reuses `/api/attachments`).

### 2.3 GST-ITC correctness (encoded, not guessed) — `lib/expense-categories.ts`
Each category carries an `itc: 'eligible' | 'blocked' | 'conditional' | 'none'`
flag from **Section 17(5)** research, plus `requiresTaxInvoice`:
- **Blocked** (no ITC ever): food & beverages, outdoor catering, motor vehicles
  ≤13 seats + their hire, club/health memberships, life/health insurance,
  employee gifts, works-contract/construction.
- **Conditional**: hotel (ITC only if room > ₹7,500/day @ 18%).
- **Eligible**: office supplies, business travel/conveyance, telecom, courier,
  professional fees, business insurance, software/subscriptions.
- **none**: electricity (GST-exempt), hand bills (no tax invoice → no ITC).
The UI shows a live ITC hint; **ITC is only counted when** `is_tax_invoice` AND a
GSTIN is present AND the category isn't blocked. A **₹10,000/day cash** flag warns
on Section 40A(3) (cash expense disallowed as a deduction above the limit).

### 2.4 Surfaces
- `/expenses` — submit form (receipt upload + category w/ ITC hint + GST fields +
  petty-cash toggle + project/billable), a filterable list (mine vs. all for
  finance), and per-row **approve / reject / reimburse** for finance roles.
- **Insights** band: total spend, pending-approval & pending-reimbursement counts/₹,
  **claimable GST-ITC** vs. blocked, spend by category, by employee, by project.
- Receipt proof served via a role-gated `GET /api/attachments?path=…`.
- Nav entry "Expenses" (all staff); approvals reuse the finance-gated pattern.

### 2.5 Out of scope for the MVP (noted for Phase 2)
OCR/SmartScan auto-extraction (could use `HF_TOKEN`), per-diem & mileage rules,
multi-receipt, batch payment runs + bank-export reconciliation, GSTR-3B Table-4
ITC export, corporate-card matching, duplicate-detection heuristics.

## 3. Constraints
- **Migration-first:** `0027` additive + idempotent, applied on the LAN/Supabase
  before the editor persists. The page is `safe()`-resilient — it renders with
  empty data if `0027` isn't applied yet.
- **Honest sourcing:** ITC eligibility is advisory and labelled; the firm's CA
  confirms before claiming. Forecasts/figures label their basis.
- **Internal only** — staff-facing; never in the client portal.
