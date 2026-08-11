# Runbook: Compliance Calendar

| Field | Value |
|---|---|
| **Owner** | Aditya Chilka (CEO) + Accountant |
| **Last updated** | 2026-05-09 |
| **FY** | 2026-27 (1 Apr 2026 → 31 Mar 2027) |
| **Links** | [ADR-005](../adrs/ADR-005-nic-irp-only.md) · [ADR-010](../adrs/ADR-010-append-only-audit-log.md) · [compliance checklist](../compliance/checklist.md) · [data-export](data-export.md) · [secret-rotation](secret-rotation.md) · [backup-restore](backup-restore.md) |

---

## Recurring Monthly Deadlines

| Due date | Task | Statutory ref | System action |
|---|---|---|---|
| **7th of month** | TDS deposit for previous month's deductions (Challan 281) | Income-Tax Act | System generates TDS summary from ERPNext `tabPayment Entry`; accountant deposits via TRACES |
| **11th of month** | **GSTR-1** filing — outward supply details | CGST §37 | `india_compliance` → GSTR-1 JSON export; accountant reviews + files on GST portal |
| **20th of month** | **GSTR-3B** filing — summary return + ITC claim + tax payment | CGST §39 | `india_compliance` → GSTR-3B JSON; accountant cross-checks with GSTR-2B reco completed in system |
| **Last day of month** | GSTR-2B becomes available on GST portal for previous month | GSTN | System auto-fetches via `india_compliance`; sends reconciliation alert to accountant |

---

## Monthly Checklist (complete by 25th of each month)

- [ ] All sales invoices for the month submitted in ERPNext with correct GSTIN, HSN/SAC, and tax amounts.
- [ ] All vendor bills entered and matched against GRNs.
- [ ] GSTR-2B fetched; reconciliation completed in system; ITC "Accepted" for all matched lines.
- [ ] "Missing in 2B" bills flagged; vendor follow-up initiated.
- [ ] Kotak bank statement for the month imported; all rows tagged (matched or manually classified).
- [ ] GSTR-1 exported, reviewed by accountant, filed on GST portal by the **11th**.
- [ ] GSTR-3B filed by the **20th**; tax payment made (ITC first, then cash ledger).
- [ ] IRN pending queue: zero invoices with `irn_pending = true` at month-end.
- [ ] Monthly backup verification per [backup-restore runbook](backup-restore.md) §5.

---

## Quarterly Deadlines

| Quarter | Period | Due date | Task |
|---|---|---|---|
| Q1 | Apr–Jun 2026 | 7 Jul 2026 | **Form 26Q** TDS return (non-salary domestic TDS) — file via TRACES |
| Q1 | Apr–Jun 2026 | 15 Jul 2026 | Issue Form 16A TDS certificates to vendors |
| Q2 | Jul–Sep 2026 | 7 Oct 2026 | Form 26Q TDS return |
| Q2 | Jul–Sep 2026 | 15 Oct 2026 | Issue Form 16A to vendors |
| Q3 | Oct–Dec 2026 | 7 Jan 2027 | Form 26Q TDS return |
| Q3 | Oct–Dec 2026 | 15 Jan 2027 | Issue Form 16A to vendors |
| Q4 | Jan–Mar 2027 | 7 Apr 2027 | Form 26Q TDS return |
| Q4 | Jan–Mar 2027 | 15 Apr 2027 | Issue Form 16A to vendors |

**TDS sections applicable per `config/company.json` `compliance.tdsRates`:**
- 194C: 1% (individual/HUF) / 2% (others)
- 194J: 10% (professional) / 2% (technical services)
- 194Q: 0.1% (purchase of goods, triggered when buyer AATO > ₹10 cr)

---

## Annual Deadlines

| Due date | Task | Owner |
|---|---|---|
| **1 Mar each year** | LUT renewal reminder — file RFD-11 on GST portal before 31 Mar | System sends alert to CEO on 1 Mar; Aditya + CA file |
| **31 Mar each year** | **LUT renewal** complete — update `gst.lutArn`, `lutValidFrom`, `lutValidTo` in Settings UI | Aditya |
| **31 Mar each year** | MSME vendor payment compliance — confirm all MSME bills paid within 45 days | Accountant |
| **1 Apr each year** | New FY document series — verify `nextSeq` reset to 1 for all doc types in `app_document_sequence` | System (auto); accountant verifies in Settings UI |
| **1 Apr each year** | **Annual audit log archive** — export previous FY `app_audit_log` to S3 Glacier per [data-export runbook](data-export.md) | Aditya |
| **1 Apr each year** | **Secret rotation** — rotate `AUTH_SECRET`, `NIC_IRP_PASSWORD`, `RESEND_API_KEY`, `FRAPPE_API_KEY/SECRET` per [secret-rotation runbook](secret-rotation.md) | Aditya |
| **1 Apr each year** | **E-invoice threshold review** — check if AATO crossed ₹5 cr; if yes, flip `eInvoiceApplicable = true` in Settings UI | Aditya + CA |
| **1 Apr each year** | **NIC IRP-only review** per [ADR-005](../adrs/ADR-005-nic-irp-only.md) — check AATO vs ₹10 cr threshold and NIC uptime log | Aditya |
| **31 Jul** | Income Tax Return (ITR-6) | CA files; system provides trial balance + P&L from ERPNext |
| **30 Sep** | Tax audit report (Form 3CA-3CD) if turnover > ₹1 crore | CA-led; system provides books from ERPNext |
| **31 Dec** | **GSTR-9** annual return (if AATO > ₹2 crore) | CA reviews `india_compliance` GSTR-9 JSON export + files |
| **31 Dec** | **GSTR-9C** reconciliation statement (if AATO > ₹5 crore) | CA-audited; requires audited financials |

---

## FY 2026-27 Month-by-Month Tracker

| Month | GSTR-1 due | GSTR-3B due | TDS deposit due | TDS return due | Other |
|---|---|---|---|---|---|
| Apr 2026 | 11 May | 20 May | 7 May | — | FY start; doc series reset; secrets rotation |
| May 2026 | 11 Jun | 20 Jun | 7 Jun | — | |
| Jun 2026 | 11 Jul | 20 Jul | 7 Jul | **7 Jul** (Q1 26Q) | Form 16A by 15 Jul |
| Jul 2026 | 11 Aug | 20 Aug | 7 Aug | — | ITR-6 due 31 Jul |
| Aug 2026 | 11 Sep | 20 Sep | 7 Sep | — | |
| Sep 2026 | 11 Oct | 20 Oct | 7 Oct | **7 Oct** (Q2 26Q) | Form 16A by 15 Oct; Tax audit 30 Sep |
| Oct 2026 | 11 Nov | 20 Nov | 7 Nov | — | |
| Nov 2026 | 11 Dec | 20 Dec | 7 Dec | — | |
| Dec 2026 | 11 Jan | 20 Jan | 7 Jan | **7 Jan** (Q3 26Q) | GSTR-9/9C due 31 Dec; Form 16A 15 Jan |
| Jan 2027 | 11 Feb | 20 Feb | 7 Feb | — | |
| Feb 2027 | 11 Mar | 20 Mar | 7 Mar | — | LUT renewal alert 1 Mar |
| Mar 2027 | 11 Apr | 20 Apr | 7 Apr | **7 Apr** (Q4 26Q) | LUT renewal by 31 Mar; FY-end archive 1 Apr; Form 16A 15 Apr |

---

## Annual 1 April Checklist

Run every year on 1 April before starting the new FY:

- [ ] LUT ARN updated in Settings UI → GST section (`lutArn`, `lutValidFrom`, `lutValidTo`).
- [ ] `app_document_sequence` rows for new FY inserted with `next_seq = 1` — verify all 9 doc types.
- [ ] Previous FY `app_audit_log` archived to S3 Glacier per [data-export runbook](data-export.md).
- [ ] `app_audit_archive` table has a new entry for the completed FY with SHA-256 verified.
- [ ] `AUTH_SECRET` rotated — users notified to re-login.
- [ ] `NIC_IRP_PASSWORD` rotated in Vercel + Frappe Cloud.
- [ ] `RESEND_API_KEY` rotated.
- [ ] `FRAPPE_API_KEY` / `FRAPPE_API_SECRET` rotated.
- [ ] AATO for completed FY confirmed with CA — update `eInvoiceApplicable` if threshold crossed.
- [ ] NIC IRP-only decision reviewed per ADR-005 revisit triggers.
- [ ] Opening balance for new FY confirmed in ERPNext (trial balance carries forward automatically).
- [ ] New FY compliance calendar reviewed and any deadline date changes noted (GST due dates can shift by CBDT/CBIC notification).
