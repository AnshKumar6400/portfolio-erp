# Rapid Circuitry ERP — Full Test Guide

End-to-end test script covering every role and every flow.
Work through it top to bottom; check each box as you go.

--- 

## 0. Setup (one time)

On the server:

```bash
cd ~/rc/erp-web && git pull origin main && docker compose up -d --build
docker exec erp-web sh -c 'cd /app && pnpm db:seed'
```

The seed creates the org + all 6 role accounts. It does **not** delete existing data.

### Login accounts

Every OTP is emailed and **all land in `anshkumar6400@gmail.com`** (the `+tag` aliases route to one inbox).

| Role | Login email |
|------|-------------|
| CEO | `anshkumar6400+ceo@gmail.com` |
| Accountant | `anshkumar6400+accounts@gmail.com` |
| Engineer | `anshkumar6400+engineer@gmail.com` |
| Sales | `anshkumar6400+sales@gmail.com` |
| Vendor | `anshkumar6400+vendor@gmail.com` |
| Client (customer) | `anshkumar6400@gmail.com` |

### How to log in
1. Open the app → you land on the login screen
2. Type the role's email → click **Send code**
3. Open `anshkumar6400@gmail.com` inbox → copy the 6-digit code
4. Type or paste it into the 6 boxes → you're signed in
5. To switch roles: top-right → **Sign out**, then repeat with a different email

### Test payment card (Razorpay test mode)
- Card: `4111 1111 1111 1111` · any future expiry · any CVV
- UPI: `success@razorpay`
- Net banking: pick any bank → auto-success

---

## 1. Login & Auth

- [ ] Login page shows **6 visible code boxes** (dark boxes, emerald border on focus)
- [ ] "Send code" → toast "Code sent!" → OTP arrives in Gmail
- [ ] Typing the 6th digit **auto-submits** and signs you in
- [ ] **Paste** a 6-digit code → signs in correctly (no "wrong code" error)
- [ ] Wrong code → toast "Incorrect code", boxes clear
- [ ] "Send magic link instead" → email arrives → clicking the link signs you in
- [ ] Sign out → land back on login → can sign in as a **different** role without refreshing

---

## 2. CEO — `anshkumar6400+ceo@gmail.com`

CEO sees **everything**.

- [ ] Sidebar shows: Dashboard, Quotations, Proforma, Invoices, Customers, Vendors, Purchase Orders, Vendor Bills, Payments, GST, Approvals, Settings
- [ ] Top-right badge reads **CEO**
- [ ] Every sidebar link **opens** (does NOT bounce to Dashboard)

### Settings
- [ ] Settings shows only **2 cards**: Users & roles, GST
- [ ] **Users & roles** → see the table of all users
- [ ] Add a new user: fill name + email + role → **Add user** → appears in the table
- [ ] Change a user's role via the dropdown → **Save** → persists on refresh
- [ ] Toggle a user **Active/Inactive** → persists

### Create a full sales cycle (do this as CEO)
- [ ] **Quotations → New** → pick customer **Ansh Kumar**
- [ ] Add a line: type a short description e.g. "pcb design"
- [ ] Click the ✦ **AI** icon → modal opens → edit the input box → **Enhance with AI** → returns a full description → edit it → **Use this**
- [ ] Fill qty + rate, pick GST % → totals compute at the bottom
- [ ] Save → quotation created; an email goes to the customer
- [ ] Open the quotation → **Send to Customer** → status becomes Sent

---

## 3. Sales — `anshkumar6400+sales@gmail.com`

Sales sees **only customer-facing** items.

- [ ] Sidebar shows ONLY: Dashboard, Quotations, Proforma, Invoices, Customers
- [ ] Sidebar does **NOT** show: Vendors, Purchase Orders, Vendor Bills, Payments, GST, Settings
- [ ] Manually type `/payments` in the URL → **redirected to Dashboard** (blocked)
- [ ] Manually type `/vendors` in the URL → **redirected to Dashboard** (blocked)
- [ ] Can create/edit a quotation normally
- [ ] AI description enhancer works here too

---

## 4. Accountant — `anshkumar6400+accounts@gmail.com`

- [ ] Sidebar shows finance items: Vendors, Purchase Orders, Vendor Bills, Payments, GST
- [ ] Sidebar does **NOT** show Settings or Approvals
- [ ] Can open Payments, Vendor Bills, GST pages
- [ ] Record a payment against a vendor bill (if any exist)

---

## 5. Engineer — `anshkumar6400+engineer@gmail.com`

- [ ] Full ERP access (same sections as CEO except Settings)
- [ ] Can see **Approvals**
- [ ] Cannot see **Settings**

---

## 6. Vendor — `anshkumar6400+vendor@gmail.com`

- [ ] Lands on the vendor portal
- [ ] Sees vendor-related info only (no internal financials)

---

## 7. Client / Customer — `anshkumar6400@gmail.com`

This is the **customer portal** — completely separate from the ERP.

- [ ] After login, lands on **My Orders** (white/clean portal, no ERP sidebar)
- [ ] Typing `/dashboard` or `/sales/quotations` → bounced back to **My Orders**
- [ ] Sees tabs: **Overview, Quotations, Proformas, Invoices, Payments**
- [ ] **Overview** → summary cards (open quotations, pending payments, totals)
- [ ] **Quotations** tab → the quotation created in step 2 appears
  - [ ] **Accept** button → status flips to Accepted
  - [ ] **Decline** button works on a pending quote
- [ ] **Proformas** tab → after CEO converts the accepted quote (step 8), a proforma appears with a **Pay** button
- [ ] **Invoices** tab → issued tax invoices appear, with Download if a PDF exists
- [ ] **Payments** tab → records of completed payments

---

## 8. Quotation → Proforma → Payment → Invoice (cross-role)

This ties CEO + Client together. Test the whole money flow:

1. [ ] **CEO**: open the accepted quotation → **Convert to Proforma**
2. [ ] Proforma is created in **draft** → it's **editable** (change a line, save)
3. [ ] **CEO**: **Send to Customer** → an email with a **"Pay Advance"** button is sent
4. [ ] **Client** (or the email link): open the **Proformas** tab → click **Pay**
5. [ ] Payment page loads → shows invoice details + amount
6. [ ] Enter the customer's email/phone → get OTP → enter it → Razorpay opens
7. [ ] Pay with test card `4111 1111 1111 1111` → success page
8. [ ] **CEO**: proforma status auto-flips to **Advance Received**; a row appears in the client's **Payments** tab
9. [ ] **CEO**: **Convert to Tax Invoice** → invoice created
10. [ ] **Client**: the invoice shows in the **Invoices** tab

---

## 9. Email action links (no login needed)

- [ ] Quotation email → **"Accept Quotation"** button → opens a branded confirmation page → status updates in ERP (check as CEO)
- [ ] Proforma email → **"Pay Advance"** button → opens the payment page directly

---

## 10. Approvals (CEO / Engineer)

- [ ] **Approvals** page lists pending quotations/proformas + POs over ₹50,000
- [ ] Document numbers are **clickable links** → open the document detail page
- [ ] Accept / Submit buttons advance the document status

---

## 11. AI Description Enhancer

- [ ] ✦ icon next to every line description (desktop + mobile)
- [ ] Modal: **both** text boxes are editable (your input AND the AI result)
- [ ] First call may take a few seconds (HuggingFace) → returns a professional description
- [ ] "Use this" inserts the (possibly edited) text into the line
- [ ] Retry generates a fresh version

---

## 12. Mobile / responsive

- [ ] On a narrow screen (< desktop), the sidebar collapses into a **hamburger ☰** in the top bar
- [ ] Tapping it slides in the nav; tapping outside closes it
- [ ] Dropdowns (GST %, customer search) are dark-themed and readable
- [ ] Scrollbars in dropdowns are thin, not chunky

---

## Known notes
- OTP/magic-link emails send from `anshkumar6400@gmail.com` (the Brevo-verified sender)
- Razorpay is in **test mode** — no real money moves; use the test card
- AI runs via HuggingFace free tier (internal use only)
