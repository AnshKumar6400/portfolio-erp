# Rapid Circuitry ERP — Tester's Guide

**App URL:** http://192.168.0.193:3001  
**Test accounts (all OTPs → anshkumar6400@gmail.com):**

| Email | Role | Access |
|---|---|---|
| anshkumar6400+ceo@gmail.com | CEO | Full access + approvals |
| anshkumar6400+accounts@gmail.com | Accountant | Finance, vendors, invoices |
| anshkumar6400+engineer@gmail.com | Engineer | Projects, BOM, inventory |
| anshkumar6400+sales@gmail.com | Sales | Quotations, customers |
| anshkumar6400+vendor@gmail.com | Vendor | Vendor portal only |

---

## 1. Login (OTP Flow)

1. Go to the app URL
2. Enter any test email above → click **Send OTP**
3. Check Gmail (anshkumar6400@gmail.com) for the code
4. Enter code → you're in

**Pass:** Dashboard loads, name/role shown in sidebar  
**Fail:** OTP not received, loop back to login

---

## 2. Organizations

> Path: **Customers** or **Vendors** in sidebar → any org → **Organizations**

### 2a. Create organization
1. Click **New Organization**
2. Fill: Legal Name, GSTIN (optional), mark as Customer or Supplier
3. Add billing address → Save

### 2b. Contacts tab
1. Open an org → **Contacts** tab
2. Add a contact with name + email + phone
3. Mark one as **Primary**

### 2c. Tasks tab *(new feature)*
1. Open an org → **Tasks** tab
2. Click **New Task** → enter title + description
3. Optionally click the **✦ sparkle** button on description → AI enhances it
4. Click **Add Images / Files** → attach an image
5. Click **Create Task** → task appears with **Open** badge

**Mark Done as CEO:**
1. Log in as CEO (`+ceo`)
2. Open same task → **Mark Done**
3. Fill completion note → sparkle to enhance → attach image → **Done & Send Email**
4. Check that org's primary contact email received a branded email with the image

**Mark Done as non-CEO:**
1. Log in as Engineer (`+engineer`)
2. Mark a task done → completion note → **Done (Request Approval)**
3. Task shows **Pending Approval**
4. Log in as CEO → go to **/approvals**
5. Under **Task Email Approvals** → click **Review**
6. See task details + completion note → **Approve & Send Email to Client**
7. Email sent, task moves to **Done**

**Reject flow:**
1. Repeat non-CEO submission
2. CEO opens approval → fill rejection reason → **Reject**
3. Task shows **Rejected**

---

## 3. Sales Documents

> Path: **Sales → Quotations / Proformas / Invoices**

### 3a. Create a quotation
1. **Sales → Quotations → New Quotation**
2. Select organization + contact
3. Add line items (description, HSN/SAC, qty, rate, GST %)
4. Click the **✦ sparkle** button on any line description to AI-enhance it
5. Save

### 3b. Send to customer
1. Open saved quotation → **Send to Customer**
2. Check the customer contact's email — should receive branded email with line items table

### 3c. Download PDF
1. Open any quotation/proforma/invoice
2. Click **Download PDF**
3. PDF downloads with:
   - RAPID CIRCUITRY wordmark header (dark badge left, company info right)
   - Green divider
   - Customer details + offer meta
   - Line items table
   - Totals (Basic Value, CGST, SGST, Total Value)
   - Terms & Conditions
   - Footer with format number

### 3d. Convert flow
1. Quotation → **Send to Customer** → customer accepts (change status to Accepted)
2. **Convert to Proforma** → proforma created
3. Proforma → **Convert to Tax Invoice** → invoice created

---

## 4. Purchase Orders

> Path: **Purchase Orders → New PO**

1. Select supplier organization
2. Add line items
3. Save → **Submit for Approval** (if total > threshold)
4. Log in as CEO → **/approvals** → **Purchase Order Approvals** → Review → **Approve**

---

## 5. Vendor Bills

> Path: **Vendor Bills → New**

1. Select supplier, fill bill number + dates
2. Add line items + upload attachment (PDF/image)
3. Save

---

## 6. Inventory Import

> Path: **Inventory → Import**

1. Upload a vendor invoice PDF
2. Wait for **"Normalizing item names…"** (Groq AI runs server-side)
3. Review the parsed line items — names are canonicalized
4. Edit any names as needed → **Confirm Import**
5. Items appear in Inventory

**Pass:** Names like "RESISTOR 10K OHM 1/4W 5%" → "Resistor 10k"  
**Fail:** "AI normalization unavailable" toast → Groq key may need renewal

---

## 7. Approvals Queue

> Path: **/approvals** (CEO only)

Verify three sections appear:
- **Sales documents** (quotations/proformas pending acceptance, draft invoices pending submission)
- **Task Email Approvals** (tasks marked done by non-CEO)
- **Purchase Order Approvals** (POs above threshold)

---

## 8. Email Templates

All emails follow the **RAPID CIRCUITRY** branded template:
- Dark header with wordmark + green accent
- Clean table layout
- Line items scroll horizontally on mobile

Trigger emails by:
- Sending a quotation/proforma → customer gets doc email
- CEO approving a task → customer gets task completion email with images
- Approving a PO → supplier gets PO confirmation

---

## 9. Role Access Matrix

| Feature | CEO | Accountant | Engineer | Sales | Vendor |
|---|:---:|:---:|:---:|:---:|:---:|
| Approvals queue | ✓ | | | | |
| Create task | ✓ | ✓ | ✓ | ✓ | |
| Send task email direct | ✓ | | | | |
| Create quotation | ✓ | ✓ | | ✓ | |
| Download PDF | ✓ | ✓ | | ✓ | |
| Inventory import | ✓ | ✓ | ✓ | | |
| Upload attachments | ✓ | ✓ | ✓ | ✓ | |
| Vendor bills | ✓ | ✓ | | | |
| Purchase orders | ✓ | ✓ | | | |

---

## Quick Smoke Test (10 min)

1. Log in as CEO → dashboard loads ✓
2. Create an org with a contact ✓
3. Create a quotation → send to customer → check email ✓
4. Download PDF from quotation ✓
5. Add a task → mark done → email fires ✓
6. Log in as Engineer → add a task → mark done → goes to approvals ✓
7. Back to CEO → approve task → email fires ✓
8. Import an inventory PDF → names normalize ✓
