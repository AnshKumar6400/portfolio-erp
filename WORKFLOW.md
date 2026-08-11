# Rapid Circuitry ERP — Full App Workflow

This document explains the entire workflow of the in-house ERP system, from creating customers to getting paid.

---

## The Big Picture

The ERP manages two main flows:

1. **Sales Flow** — you sell something to a customer (Quotation → Proforma → Invoice → Payment)
2. **Purchase Flow** — you buy something from a vendor (Purchase Order → GRN → Vendor Bill → Payment)

Everything feeds into **GST reports** at the end of the month.

---

## Sales Flow (Customer Side)

### Step 1 — Create a Customer
Go to **Customers → New Customer**. Enter the customer's legal name, GSTIN, billing address, email, and phone. The GSTIN determines whether GST is charged as CGST+SGST (same state — Telangana) or IGST (different state).

### Step 2 — Create a Quotation
Go to **Sales → Quotations → New**. Select the customer, add line items (products/services with HSN/SAC codes and rates), set a validity date, and save. The system automatically calculates GST.

**What happens automatically when you save:**
- A quotation number is allocated (e.g., QT/26-27/0001)
- An email is sent to the customer with the full quotation
- The email has a green **"Accept Quotation"** button — the customer clicks it and the status updates automatically in the ERP (no manual step needed)
- An SMS is also sent if the customer has a phone number

**Quotation statuses:**
- `Draft` → just created
- `Sent` → email delivered
- `Accepted` → customer accepted (either via email button or you marked it manually)
- `Rejected` → customer declined
- `Expired` → validity date passed

### Step 3 — Convert to Proforma Invoice
Once the quotation is accepted, open it and click **"Convert to Proforma"**. This creates a Proforma Invoice (used for advance payment requests).

**What happens automatically:**
- A proforma number is allocated (e.g., PI/26-27/0001)
- An email is sent to the customer with the proforma
- The email has a **"Confirm Advance Payment"** button — the customer clicks it when they've made the payment, and the ERP records it automatically

**Proforma statuses:**
- `Draft` → just created
- `Advance Received` → customer confirmed payment (via email button or manually)
- `Submitted` → finalized

### Step 4 — Convert to Tax Invoice
Once the advance is received, open the proforma and click **"Convert to Tax Invoice"**. This creates the final GST-compliant tax invoice.

**What happens automatically:**
- A tax invoice number is allocated (e.g., TI/26-27/0001)
- An email is sent to the customer with the invoice
- GST breakup (CGST/SGST or IGST) is printed on the invoice

**Tax Invoice statuses:**
- `Draft` → just created
- `Submitted` → issued to customer
- `Cancelled` → voided (auto-creates a Credit Note)

### Summary of Sales Flow

```
Customer Created
       ↓
  Quotation (email sent with "Accept" button)
       ↓  customer accepts (via email or manually)
  Proforma Invoice (email sent with "Confirm Payment" button)
       ↓  advance received (via email or manually)
  Tax Invoice (email sent)
       ↓
  Submitted / GST filed
```

---

## Purchase Flow (Vendor Side)

### Step 1 — Create a Vendor
Go to **Vendors → New Vendor**. Enter GSTIN, legal name, address, and bank details (for TDS and payments).

### Step 2 — Create a Purchase Order
Go to **Purchase Orders → New**. Select the vendor, add items, set expected delivery date. Once saved, an approval email is sent to the vendor.

**PO statuses:**
- `Draft` → being prepared
- `Sent` → sent to vendor
- `Approved` → vendor acknowledged
- `Partially Received` → some items received
- `Received` → all items received
- `Cancelled` → voided

### Step 3 — Record Goods Received (GRN)
When goods arrive, go to the PO and click **New GRN** (Goods Received Note). Record what was received and when. The PO status auto-updates.

### Step 4 — Vendor Bill (Invoice from Vendor)
Go to **Vendor Bills → New**. Enter the vendor's invoice number, amount, and link to the PO. The system calculates TDS (Tax Deducted at Source) if applicable.

**Vendor Bill statuses:**
- `Draft` → entered
- `Approved` → approved for payment
- `Partially Paid` → some payment made
- `Paid` → fully paid

### Step 5 — Record Payment
Go to **Payments → New** (or open the vendor bill). Record the payment amount, date, bank account, and UTR number. The vendor bill status updates automatically.

### Summary of Purchase Flow

```
Vendor Created
       ↓
  Purchase Order (email to vendor)
       ↓
  GRN — goods arrive
       ↓
  Vendor Bill entered
       ↓
  Payment recorded
```

---

## Masters (Reference Data)

These are one-time setups that everything else depends on:

| Section | What it stores |
|---------|---------------|
| **Customers** | Names, GSTINs, addresses, emails, state codes |
| **Vendors** | Names, GSTINs, bank details, TDS section |
| **Items** | Product/service catalogue with HSN/SAC codes and GST rates |
| **Settings → Company** | Your org name, GSTIN, address, bank details |
| **Settings → Numbering** | Series format for quotations, invoices, POs (e.g., QT/YY-YY/####) |
| **Settings → GST** | State code (36 = Telangana), filing details |

---

## GST & Compliance

- **CGST + SGST** — charged when customer is in Telangana (same state as Rapid Circuitry)
- **IGST** — charged when customer is in any other state
- GST is calculated automatically based on the customer's state code and the item's GST rate
- **GST Reports** — go to the GST section to see GSTR-1 (sales) and GSTR-2 (purchases) summaries
- **E-Invoice** — for eligible invoices, the system can generate an IRN (Invoice Reference Number) from the NIC portal

---

## Approvals

- Certain actions (e.g., high-value POs) go through the **Approvals** module
- An approver gets notified and can approve/reject from the Approvals page
- The document is locked for editing while pending approval

---

## Audit Log

Every action in the system — create, edit, status change, email sent — is recorded in the **Audit Log**. You can see who did what and when. Actions taken by customers via email links are also recorded (shown as "via email link").

---

## Notifications

The system sends emails and SMS automatically for:

| Event | Who gets notified |
|-------|------------------|
| Quotation created | Customer (with Accept button) |
| Proforma created | Customer (with Confirm Payment button) |
| Tax Invoice created | Customer |
| PO approved | Vendor |
| Status changes (submitted, advance received, accepted) | Customer |

SMS is sent via Fast2SMS if the customer/vendor has a phone number and SMS is configured.

---

## Portals

There are read-only portals for:
- **Customer Portal** — customers can view their documents
- **Vendor Portal** — vendors can view their POs
- **CA Portal** — chartered accountant can access GST and financial reports

---

## Bank Reconciliation

Go to **Bank Reconcile** to match your bank statement transactions against recorded payments. This helps confirm that every payment in the ERP matches your actual bank account.

---

## Settings Reference

| Setting | Purpose |
|---------|---------|
| Company | Legal name, GSTIN, address |
| Banking | Bank accounts for payment recording |
| Numbering | Document number series (reset yearly per FY) |
| Branding | Logo and letterhead for PDF documents |
| Notifications | SMTP email config, SMS API key |
| Tax | Default GST rates |
| Users | Add/remove ERP users and assign roles (CEO, Accountant, Sales) |
| Opening Balances | One-time entry for historical balances when going live |
