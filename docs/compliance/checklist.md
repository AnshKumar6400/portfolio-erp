# Caropet — Operational Compliance Checklist (FY 2026-27)

Source-of-truth for statutory cadence. Every task ties back to `/config/company.json` and `/docs/research/compliance-deep-dive.md`. Build automated calendar reminders into the SaaS — see `docs/runbooks/compliance-calendar.md` for system-side reminder cron.

Sign-off pattern: each completed task gets `actor + date + reference number` recorded in `app_compliance_log`.

---

## Daily

| Task | Owner | System action |
|---|---|---|
| Capture RBI reference rate (USD/EUR) at 18:30 IST for tomorrow's invoices | system | cron `pdf-svc:fx-fetch` |
| Process IRN retry queue (failed e-invoices) | system | BullMQ worker |
| Sync inbound webhook inbox from Frappe → Next.js | system | BullMQ worker |
| Health check: NIC IRP, EWB portal, GSTN, Resend, Frappe Cloud | system | `/api/health` cron |

---

## Weekly (Monday morning)

| Task | Owner | Reference |
|---|---|---|
| Review pending approvals queue (POs > ₹50k, vendor bills > ₹2L) | CEO | `/approvals` |
| Confirm bank statement parsed + reconciled to system | accountant | `/bank-reconcile` |
| Review e-way bills generated last week + their status | accountant | `/eway-bills` |
| Check MSME vendors on day-30 / day-40 of 45-day clock | accountant | `/vendors?msme=true&overdue=soon` |
| Review aged receivables ≥ 30 days; trigger reminder emails | accountant | `/customers/aged` |

---

## Monthly

### By 7th of next month
- **TDS payment** (challan ITNS-281) for previous month's deductions — `accountant`. Cite TDS section, receipt UTR.

### By 10th of next month  
- **GSTR-7** (TDS under GST, only if applicable to Caropet) — skip unless registered as TDS deductor under GST.

### By 11th of next month
- **GSTR-1 / IFF** — outward supplies. Generate JSON via `india_compliance`, upload to GSTN portal, capture ARN. Reconcile against books before filing. — `accountant + CEO sign-off`.

### By 13th of next month (QRMP filers only — only if AATO ≤ ₹5cr)
- **GSTR-1 quarterly** if on QRMP scheme.

### By 18th of next month (or 14th–18th)
- **Pull GSTR-2B** for previous month — `system + accountant`. Run reconciliation tool, accept matched, dispute mismatches with vendors. Block ITC claim until resolved.

### By 20th of next month
- **GSTR-3B** — monthly summary. Include ITC from reconciled 2B only (no provisional ITC since 1 Jan 2022). Pay tax liability. — `accountant + CEO sign-off`.

### Last day of month
- Month-end FX revaluation of foreign-currency receivables/payables — `accountant`. Posts unrealised FX gain/loss to GL.
- Issue invoice to clients on retainer/AMC contracts — `accountant`.

---

## Quarterly (TDS quarters: Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar)

### By 30th of Jul, 30th of Oct, 30th of Jan, 31st of May
- **Form 26Q** (non-salary TDS) — quarterly e-TDS return with Traces. Includes 194C, 194J, 194Q deductions. — `accountant`.
- **Form 24Q** if Caropet pays salaries — quarterly salary TDS return.
- **Form 27Q** if Caropet pays non-residents — quarterly TDS on NR payments.

### By 30th of Apr (Q4 only) and 30th of Oct (H1)
- **MSME-1** — half-yearly return on dues to MSE vendors > 45 days. Per §43B(h) Income Tax Act + MCA rule. — `CEO + CA`.

### By 18th of next quarter
- **GSTR-9** drafting begins for previous FY (annual return). Due 31 Dec next FY. Applies if AATO > ₹2 cr.

---

## Annual

### By 31st of March (end of FY)
- **LUT renewal (RFD-11)** — file Letter of Undertaking for next FY's exports without IGST. Capture ARN, store in `/config/company.json → gst.lutArn`. — `CEO`.
- Year-end inventory count, write-off obsolete components — `accountant`.
- FA depreciation calculation finalized — `accountant + CA`.

### By 30th of April (start of new FY)
- Reset all document series in `/config/company.json → documentSeries.*.current` to new FY format `{prefix}/2027-28/0001`. System auto-resets via FY scheduler — verify.
- Accept new TDS rate chart updates from CBIC — `accountant`.
- Year-end book closing, opening balance entries verified — `accountant`.

### By 31st of October
- **Tax audit (§44AB)** — applies if turnover > ₹1 cr (business) or ₹50 lakh (profession). Caropet probably qualifies; CA files Form 3CA + 3CD.
- **Form 3CEB** — international transactions (transfer pricing) — only if applicable.

### By 31st of December (next FY)
- **GSTR-9** — annual GST return for previous FY. Required if AATO > ₹2 cr. — `CA`.
- **GSTR-9C** — reconciliation statement. Required if AATO > ₹5 cr. — `CA`.

### Within 30 days of AGM
- **MCA AOC-4** — financial statements. — `company secretary / CA`.
- **MCA MGT-7** — annual return. — `company secretary / CA`.

### Annually (by 30th of Sep typically)
- **Income tax return (ITR-6)** for the company — `CA`.
- **Director KYC (DIR-3 KYC)** — by 30th Sep.

---

## Event-driven (no fixed date)

| Trigger | Task | Owner |
|---|---|---|
| Crossing AATO ₹5 cr | Set `gst.eInvoiceApplicable = true` in Settings; this is irreversible. Begin IRN on every B2B invoice. | CEO + accountant |
| Crossing AATO ₹10 cr | Implement 30-day IRN reporting deadline rule (system rejects invoices >30 days old without IRN). | system |
| New foreign client | Verify LUT in force; capture export type code; capture FX rate at invoice date. | accountant |
| Component movement >₹50k inter-state | Generate e-way bill before dispatch; capture EWB number, vehicle, validity. | accountant |
| Vendor TDS lower-deduction certificate (§197) received | Update vendor master with cert ref + valid-till; system applies lower rate till expiry. | accountant |
| Director / shareholder change | MCA filing within 15-30 days (DIR-12 / SH-7). | CS / CA |
| Bank account / address change | Update GST portal (REG-14), update `/config/company.json`, reissue letterhead. | accountant + CEO |

---

## Retention

Per CGST §36 + Income-Tax Act 2025 §393/394: minimum **8 years from due date of annual return**. Implementation: append-only ledger; annual snapshot to S3 Glacier on 1 May (next FY). See `docs/runbooks/data-export.md`.
