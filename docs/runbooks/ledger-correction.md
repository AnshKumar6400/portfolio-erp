# Runbook: Ledger Correction

| Field | Value |
|---|---|
| **Owner** | Aditya Chilka (CEO) + Accountant |
| **Last updated** | 2026-05-09 |
| **Links** | [ADR-010](../adrs/ADR-010-append-only-audit-log.md) · [ADR-006](../adrs/ADR-006-shared-postgres.md) · [backup-restore](backup-restore.md) · [incident-response](incident-response.md) · [compliance-calendar](compliance-calendar.md) |

---

## Guiding Principle

**Never directly edit posted accounting entries in the database.** ERPNext enforces double-entry bookkeeping; direct edits to `tabGeneral Ledger` or `tabJournal Entry` bypass validation, break trial balance, and create audit risk under CGST §35 and Income-Tax Act §44AA.

The correct approach for every scenario below is to **cancel and amend** (preferred) or post a **reversing journal entry** (when cancellation is not possible). All corrections are logged in `app_audit_log`.

---

## Decision Tree

```
Is the incorrect entry a Sales Invoice?
  YES → Can it be cancelled without affecting a filed GST return?
          YES → §1 Cancel and Resubmit
          NO  → §2 Credit Note (amendment)
  NO → Is it a Journal Entry or Payment Entry?
          YES → Can it be cancelled?
                  YES → §1 Cancel and Resubmit
                  NO  → §3 Reversing Journal Entry
  NO → Is it a Purchase Invoice / Vendor Bill?
          YES → §4 Debit Note or cancel + re-enter
```

---

## 1 — Cancel and Resubmit (Preferred Path)

Use when the entry was posted in the current open period and has **not** been included in a filed GSTR-1, GSTR-3B, or TDS return.

### Step 1 — Verify the Entry is Safe to Cancel

Before cancelling, confirm:
- The GST period for this entry's date has not been filed on the GST portal (check with accountant).
- The entry is not linked to a cleared bank transaction in `app_bank_transaction`.
- No downstream documents depend on it (e.g., a Sales Invoice with a linked Payment Entry must have the Payment Entry cancelled first).

### Step 2 — Cancel in ERPNext

1. ERPNext → open the document (Sales Invoice / Journal Entry / Payment Entry).
2. Click **Cancel** → confirm. ERPNext reverses all GL entries automatically.
3. Verify: ERPNext → Accounts → General Ledger → filter by the original document → confirm all rows show `is_cancelled = 1`.

### Step 3 — Amend and Resubmit

1. On the cancelled document, click **Amend** — ERPNext creates a new draft with the same data.
2. Correct the error (wrong amount, wrong account, wrong GSTIN, etc.).
3. Review all fields before submitting.
4. Click **Submit** — ERPNext posts corrected GL entries and (if applicable) generates a new IRN via NIC IRP.

### Step 4 — Audit Log

```sql
INSERT INTO app_audit_log
  (org_id, event_type, entity_type, entity_id,
   actor_user_id, actor_ip, before_json, after_json, created_at)
VALUES
  (1, 'ledger_corrected', 'sales_invoice', 'RC/2026-27/0042',
   'aditya@rapidcircuitry.com', '203.0.113.1',
   '{"error":"wrong_gstin","original_gstin":"29AABCD1234E1Z5"}',
   '{"corrected_gstin":"36AABCD1234E1Z5","amended_doc":"RC/2026-27/0042-1"}',
   NOW());
```

---

## 2 — Credit Note for Sales Invoice (Filed Period)

Use when the Sales Invoice was included in an already-filed GSTR-1 and the error requires a value adjustment.

A Credit Note (Sales Return) posts a negative GL entry and appears in GSTR-1 as a credit note in the current filing period — it does **not** amend the past period.

### Step 1 — Create Credit Note

1. ERPNext → Sales Invoice → open the original invoice.
2. Click **Return / Credit Note** → ERPNext pre-populates the credit note with all original line items.
3. Adjust quantities or amounts to reflect the correction (e.g., if the invoice amount was overstated by ₹5,000, set the credit note line to ₹5,000).
4. Verify GST amounts are correctly reversed (CGST, SGST or IGST as applicable).
5. Submit the credit note.

### Step 2 — Communicate to Accountant

- Accountant must include the credit note in the **current month's GSTR-1** (it appears automatically in `india_compliance` GSTR-1 export under the credit note section).
- If the overpayment has already been received from the customer, raise a refund or adjust against the next invoice.

### Step 3 — IRN for Credit Note

If the original invoice had an IRN and the credit note value exceeds ₹1,00,000, the credit note also requires an IRN. ERPNext + `india_compliance` handle this automatically on submit — verify the IRN field is populated on the credit note document.

### Step 4 — Audit Log

```sql
INSERT INTO app_audit_log
  (org_id, event_type, entity_type, entity_id,
   actor_user_id, actor_ip, before_json, after_json, created_at)
VALUES
  (1, 'credit_note_issued', 'sales_invoice', 'RC/2026-27/0042',
   'accounts@caropet.in', '203.0.113.1',
   '{"original_amount":105000}',
   '{"credit_note_doc":"RC-CR/2026-27/0001","credit_amount":5000}',
   NOW());
```

---

## 3 — Reversing Journal Entry (Cannot Cancel)

Use when a Journal Entry or Payment Entry cannot be cancelled because:
- It is linked to a cleared bank transaction (reconciled).
- It is in a closed accounting period (ERPNext period closing voucher posted).
- The original document belongs to a completed FY.

### Step 1 — Create Reversing Journal Entry

1. ERPNext → Accounts → Journal Entry → **New**.
2. Set **Posting Date** to today (current open period).
3. Enter the **exact opposite** of the incorrect entry:
   - If the original debited `Accounts Receivable ₹10,000`, the reversal credits `Accounts Receivable ₹10,000`.
   - If the original credited `Sales ₹10,000`, the reversal debits `Sales ₹10,000`.
4. **User Remark**: `"Reversal of JV-2026-0042 — [reason for correction]"`.
5. Submit.

### Step 2 — Post Correcting Entry

After the reversal, post a new Journal Entry with the correct values:
1. ERPNext → Accounts → Journal Entry → **New**.
2. Enter the correct debit/credit lines.
3. **User Remark**: `"Correction replacing JV-2026-0042 — [reason]"`.
4. Submit.

### Step 3 — Verify Trial Balance

1. ERPNext → Accounts → Trial Balance → run for the affected period.
2. Confirm the net effect of (original + reversal + correction) is zero for the accounts touched by the error, and the correct net amount appears via the correction entry.
3. Share the trial balance snapshot with the accountant for sign-off.

### Step 4 — Audit Log

```sql
INSERT INTO app_audit_log
  (org_id, event_type, entity_type, entity_id,
   actor_user_id, actor_ip, before_json, after_json, created_at)
VALUES
  (1, 'ledger_corrected', 'journal_entry', 'JV-2026-0042',
   'aditya@rapidcircuitry.com', '203.0.113.1',
   '{"error":"wrong_account","original_entry":"JV-2026-0042"}',
   '{"reversal_entry":"JV-2026-0099","correction_entry":"JV-2026-0100"}',
   NOW());
```

---

## 4 — Vendor Bill / Purchase Invoice Correction

### Wrong Amount — Not Yet Paid

1. Cancel the Purchase Invoice in ERPNext (same as §1).
2. Create a new Purchase Invoice with the correct amount.
3. Match the new invoice to the GRN (if applicable).

### Wrong Amount — Already Paid

- If **overpaid**: create a **Debit Note** (Purchase Return) for the overpaid amount. The vendor refunds or adjusts against the next bill.
- If **underpaid**: create an additional Payment Entry for the shortfall.

### Wrong Vendor GSTIN

This affects ITC eligibility. If the bill is not yet reconciled against GSTR-2B:
1. Cancel and resubmit with the correct GSTIN.

If already reconciled: raise with the vendor to issue a corrected invoice. In ERPNext → vendor bill → add a note in **User Remark**. Mark ITC as "Pending" until the corrected bill is received.

---

## 5 — When to Escalate to CA

Escalate to the CA before making any correction if:

- The error is in a **filed GST return period** and the correction changes output tax liability (requires GSTR-1 amendment in a future filing — different from a credit note).
- The error affects **TDS deducted** — TDS corrections require a revised TDS return (Form 26Q) filed via TRACES.
- The correction is in a **closed FY** — the CA must advise on whether to reopen the books or use a prior-period adjustment entry.
- The error was caused by a **system bug** — document in an incident report per [incident-response runbook](incident-response.md) before correcting.

---

## Checklist Summary

- [ ] Correction method chosen (cancel+resubmit / credit note / reversing JE / debit note).
- [ ] CA consulted if the error is in a filed period or closed FY.
- [ ] Correction posted in ERPNext with clear User Remark referencing the original document.
- [ ] Trial balance verified post-correction.
- [ ] IRN generated for credit note if applicable.
- [ ] `app_audit_log` entry created recording the correction.
- [ ] Accountant sign-off obtained and noted.
