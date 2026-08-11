# Rapid Circuitry ERP — Tester's Guide

**App URL:** http://192.168.0.193:3001  
**Test login:** use your email — you'll get a 6-digit OTP  
**Date:** June 2026

---

## Before You Start

- Use Chrome or Edge (latest)
- You need a user account — ask the admin to create one for you
- Screenshots help when reporting bugs — include the URL, what you expected, and what happened
- Report bugs with: **Steps to reproduce → What happened → What should have happened**

---

## 1. LOGIN & AUTH

### 1.1 OTP Login
1. Go to the app URL
2. Enter your email → click **Send OTP**
3. Check your inbox — a 6-digit code should arrive within 1 minute
4. Enter the code → you should land on the dashboard

**Check:**
- [ ] OTP email arrives (check spam too)
- [ ] Wrong code shows an error, not a crash
- [ ] Code expires after 10 minutes (try using an old one)
- [ ] After login, refreshing the page keeps you logged in
- [ ] Clicking **Sign Out** logs you out and redirects to login

---

## 2. DASHBOARD

1. Log in as CEO
2. Go to `/dashboard`

**Check:**
- [ ] KPI tiles load (Cash, Revenue, Receivables, Payables, GST Liability)
- [ ] Ageing buckets show (0–30, 31–60, 61–90, 90+ days)
- [ ] No blank or broken tiles
- [ ] Numbers look roughly correct (not ₹0 everywhere if data exists)

---

## 3. ORGANISATIONS (Customers & Vendors)

### 3.1 Create a Customer
1. Go to **Organisations → New**
2. Fill in: Legal Name, Trade Name, GSTIN, PAN, address
3. Check **Is Customer** → Save

**Check:**
- [ ] Organisation appears in the list
- [ ] GSTIN format is validated (15 characters)
- [ ] You can add a contact (name, email, phone) to the org

### 3.2 Create a Vendor
Same as above but check **Is Supplier**

### 3.3 Edit & Deactivate
1. Open an organisation → edit details → Save
2. Deactivate it → confirm it disappears from the active list
3. Toggle to show inactive → it should reappear

---

## 4. SALES — QUOTATION FLOW

### 4.1 Create a Quotation
1. Go to **Sales → Quotations → New**
2. Select a customer, add 2–3 line items (description, qty, rate, GST %)
3. Add a note, set validity date → Save as Draft

**Check:**
- [ ] Document number auto-assigned (e.g., RC-QT-0001)
- [ ] Line totals calculate correctly
- [ ] GST (CGST + SGST or IGST) calculates correctly
- [ ] Grand total = subtotal + GST

### 4.2 Send Quotation
1. Open the draft quotation → click **Send**
2. Status should change to **Sent**

**Check:**
- [ ] Customer receives an email with the quotation PDF attached
- [ ] PDF shows correct company details (Caropet Technologies, GSTIN 36AAJCC4328F1ZR, Banjara Hills address)
- [ ] "From" email shows `accounts@rapidcircuitry.com` (not a Gmail address)

### 4.3 Accept / Reject Quotation
- Open a Sent quotation → click **Mark as Accepted** → status = Accepted
- Try **Mark as Rejected** on another → status = Rejected

### 4.4 Convert to Proforma
1. Open an Accepted quotation → click **Convert to Proforma**
2. Should redirect to the new Proforma Invoice

**Check:**
- [ ] All line items carried over correctly
- [ ] Proforma number assigned (e.g., RC-PRF-0001)

---

## 5. SALES — PROFORMA INVOICE

### 5.1 Send Proforma
1. Open a Proforma → click **Send to Customer**

**Check:**
- [ ] Customer gets email with PDF attached
- [ ] Email has a **Pay Advance** button/link

### 5.2 Record Advance Payment
1. Open Proforma → **Record Payment**
2. Enter amount (partial is fine), payment method, date

**Check:**
- [ ] Payment amount reflected on the proforma
- [ ] Status updates (e.g., Advance Received)

### 5.3 Convert to Tax Invoice
1. Open Proforma → **Convert to Tax Invoice**

**Check:**
- [ ] Tax Invoice created with correct line items
- [ ] Invoice number assigned (e.g., RC-INV-0001)

---

## 6. SALES — TAX INVOICE

### 6.1 Create Invoice Directly
1. Go to **Sales → Invoices → New**
2. Select customer, add lines, save

### 6.2 PDF & Email
1. Open invoice → **Download PDF**
2. Click **Send to Customer**

**Check:**
- [ ] PDF has: company name, GSTIN, address, invoice number, QR code
- [ ] All line items, GST breakup, grand total correct
- [ ] Customer email arrives with PDF attached

### 6.3 Record Payment
1. Open invoice → **Record Payment** → enter amount

**Check:**
- [ ] Outstanding balance reduces
- [ ] Status updates to Paid when fully settled

### 6.4 Cancel Invoice
1. Open a submitted invoice → **Cancel**

**Check:**
- [ ] Status changes to Cancelled
- [ ] Cannot edit a cancelled invoice

---

## 7. CUSTOMER PORTAL

1. Log in as a **client** role user (ask admin to create one linked to a customer org)
2. Go to `/portal/customer`

**Check:**
- [ ] Only sees their own quotations, proformas, invoices
- [ ] Can **Accept** or **Decline** a quotation
- [ ] Cannot see other customers' data
- [ ] Pay link works (if Razorpay configured)

---

## 8. PURCHASE ORDERS

### 8.1 Create PO
1. Go to **Purchase Orders → New**
2. Select vendor, add line items (description, qty), set delivery date → Save

**Check:**
- [ ] PO number assigned, status = Draft

### 8.2 Approve PO
- POs **under ₹50,000** → auto-approved
- POs **over ₹50,000** → goes to CEO's Approvals queue

**Check:**
- [ ] Small PO: status jumps to Approved automatically
- [ ] Large PO: appears in `/approvals` for CEO
- [ ] CEO can Approve → PO status updates
- [ ] CEO can Reject with reason

### 8.3 Send PO to Vendor
1. Open Approved PO → **Send to Vendor**

**Check:**
- [ ] Vendor receives email with PO PDF
- [ ] PDF shows correct line items and delivery date

### 8.4 Goods Receipt Note (GRN)
1. Open an Approved PO → **Create GRN**
2. Enter quantities actually received

**Check:**
- [ ] Inventory increases for received items
- [ ] PO status updates to Partially Received or Received

---

## 9. VENDOR BILLS

### 9.1 Create Vendor Bill
1. Go to **Vendor Bills → New**
2. Select vendor, link to a PO (optional), add line items with rates → Save

**Check:**
- [ ] Bill number assigned
- [ ] GST (ITC) breakup shown correctly

### 9.2 Mark Bill as Paid
1. Open bill → **Mark as Paid** → enter amount, date, TDS if applicable

**Check:**
- [ ] Bill status updates
- [ ] Payment appears in Payments module

---

## 10. INVENTORY

### 10.1 View Stock
Go to **Inventory**

**Check:**
- [ ] Items listed with current quantities
- [ ] After a GRN, the received item's qty increased
- [ ] Negative stock not possible (blocked)

### 10.2 Manual Adjustment
1. Open an item → **Adjust Stock**
2. Enter qty change (positive = stock in, negative = stock out) and reason

**Check:**
- [ ] Qty updates immediately
- [ ] Reason is saved and visible

### 10.3 Bulk Import
1. Go to **Inventory → Import**
2. Upload a CSV (ask admin for the sample format)

**Check:**
- [ ] Preview shows parsed rows before confirming
- [ ] After confirm, items appear in inventory
- [ ] Invalid rows are flagged, not silently skipped

---

## 11. PAYMENTS

### 11.1 Receivables View
Go to **Payments**

**Check:**
- [ ] Outstanding invoices listed with due amounts
- [ ] Paid invoices not shown as outstanding

### 11.2 Record Vendor Payment
1. Go to **Payments → New**
2. Select vendor bill, enter amount, method (bank/UPI/cheque/cash), date, TDS if any → Save

**Check:**
- [ ] Bill outstanding balance reduces
- [ ] Payment appears in payment history

---

## 12. APPROVALS

1. Create a PO over ₹50,000 (log in as non-CEO user)
2. Log in as CEO → go to `/approvals`

**Check:**
- [ ] PO appears in queue
- [ ] CEO approves → PO status updates, creator sees new status
- [ ] CEO rejects with reason → reason visible on the PO

---

## 13. GST REPORTS

Go to **GST**

**Check:**
- [ ] GSTR-1 shows outward supplies (B2B by GSTIN, B2C summary)
- [ ] Tax amounts match what's on the invoices
- [ ] GSTR-3B shows output tax minus ITC
- [ ] Month/quarter filter changes the data

---

## 14. SETTINGS *(CEO only)*

### 14.1 Company Info — `/settings/company`
**Check:**
- [ ] Legal Name: Caropet Technologies Private Limited
- [ ] CIN: U74999TG2021PTC150690
- [ ] GSTIN: 36AAJCC4328F1ZR
- [ ] Address: Banjara Hills, Hyderabad 500034

### 14.2 Banking — `/settings/banking`
**Check:**
- [ ] Bank: Kotak Mahindra Bank
- [ ] Account: 5545498909, IFSC: KKBK0007461

### 14.3 Users & Roles — `/settings/users`
**Check:**
- [ ] Can invite a new user by email
- [ ] Can change a user's role
- [ ] Can deactivate a user

### 14.4 Document Numbering — `/settings/numbering`
**Check:**
- [ ] Can change prefix
- [ ] Next document uses the updated format

---

## 15. BANK RECONCILIATION

1. Go to **Bank Reconcile**
2. Upload a bank statement CSV (ask admin for the sample format)

**Check:**
- [ ] Transactions parsed and listed
- [ ] System suggests matches to existing payments
- [ ] Matched transactions marked as reconciled
- [ ] Unmatched transactions flagged for manual review

---

## 16. ROLE ISOLATION

Test with accounts of different roles:

| Page / Action | CEO | Accountant | Sales | Engineer |
|---|:---:|:---:|:---:|:---:|
| Dashboard KPIs | ✓ | ✗ | ✗ | ✗ |
| Create Tax Invoice | ✓ | ✓ | ✗ | ✗ |
| Create Quotation | ✓ | ✗ | ✓ | ✗ |
| Approve PO | ✓ | ✗ | ✗ | ✗ |
| GST Reports | ✓ | ✓ | ✗ | ✗ |
| Settings | ✓ | ✗ | ✗ | ✗ |

**Check:** Accessing a restricted page should show an error or redirect — not a crash or blank screen.

---

## 17. EDGE CASES

- [ ] Create a quotation with no line items → validation error shown
- [ ] Enter negative quantity on a line item → rejected
- [ ] Enter an invalid GSTIN (wrong length/format) → error shown
- [ ] Try to convert a Rejected quotation to proforma → blocked
- [ ] Upload a non-CSV file to inventory import → error shown
- [ ] Try to edit a Cancelled invoice → blocked
- [ ] Log in on two browsers at the same time → both sessions should work independently
- [ ] Open the app on a mobile phone browser → login, dashboard, and PDF view should be usable

---

## 18. EMAIL CHECKS

Every outgoing email should:
- [ ] Come **from** `accounts@rapidcircuitry.com` (not a Gmail address)
- [ ] Have a subject matching the document (e.g., "Quotation RC-QT-0001 — ₹25,000")
- [ ] Have a PDF attached (for all sales docs and POs)
- [ ] Show correct company name, GSTIN, and address in the PDF
- [ ] Not land in spam (note it if it does)

---

## Bug Report Template

```
Feature: [e.g., Quotation → Send to Customer]
Steps:
  1.
  2.
  3.
Expected:
Actual:
Screenshot: [attach]
Browser / Device:
```

---

*Rapid Circuitry ERP — Testing Guide — June 2026*
