# Rapid Circuitry ERP — Full Manual Test Guide

> **Audience:** A tester with no prior knowledge of the app. Follow this top to bottom. Every step has an **Action**, an **Expected result**, and a **☐ Pass / ☐ Fail** box. When something fails, fill in the **Bug report** template at the bottom — do **not** skip; just note it and continue.
>
> **Goal:** Exercise every role's workflow and every module so we know the build is correct before customers use it.

---

## 0. Before you start

### 0.1 What you need
- The app URL (e.g. `http://192.168.0.193:3001`). Replace `<APP>` below with it.
- Access to the **shared inbox `anshkumar6400@gmail.com`** — every sign-in code (for *all* roles) is delivered here (Gmail "+alias" addresses all route to this one inbox). If you don't have inbox access, ask the admin to either (a) give you access, or (b) enable the dev sign-in bypass code on a staging build (`DEV_OTP_BYPASS`).
- A desktop browser (Chrome/Edge) **and** a phone browser (for mobile + PWA checks).
- A note pad / this doc to tick boxes.

### 0.2 Test accounts (sign in with the email; the 6-digit code arrives at `anshkumar6400@gmail.com`)

| Role | Sign-in email | What they should see |
|------|---------------|----------------------|
| **CEO** | `anshkumar6400+ceo@gmail.com` | Everything (incl. Settings + Approvals) |
| **Accountant** | `anshkumar6400+accounts@gmail.com` | Sales, Organizations, Purchasing, Payments, GST (no Settings/Approvals) |
| **Engineer** | `anshkumar6400+engineer@gmail.com` | Full ERP incl. Approvals (no Settings) |
| **Sales** | `anshkumar6400+sales@gmail.com` | Dashboard, Quotations, Proforma, Invoices, Organizations only |
| **Vendor** | `anshkumar6400+vendor@gmail.com` | Vendor portal |
| **Client (customer)** | `anshkumar6400@gmail.com` | "My Orders" customer portal only |

> The seed also creates one demo organization **"Ansh Kumar Enterprises"** (a Customer) with one primary contact **Ansh Kumar** whose email is `anshkumar6400@gmail.com`. That's why the Client login lands on that company's portal.

### 0.3 How sign-in works (do this for every role)
1. Go to `<APP>/login`.
2. Type the role's email → click **Send code**.
3. Open `anshkumar6400@gmail.com`, find the newest "RapidCircuitry sign-in code" email, copy the 6 digits.
4. Type the 6 digits → you're signed in.
5. To switch roles: use the avatar/menu to **Sign out**, then repeat with the next email. (Or use a separate browser/incognito window per role — handy for the customer-portal tests.)

### 0.4 Glossary
- **Quotation → Proforma → Tax Invoice** is the sales chain. A quotation is a price offer; a proforma is a request for advance payment; a tax invoice is the final GST invoice.
- **Organization** = a company you deal with (a Customer and/or a Vendor). **Contact** = a person inside that company.
- **Place of supply / Intra-state vs Inter-state** = GST rule: same state as us (Telangana, code 36) → CGST+SGST; different state → IGST.

---

## 1. Authentication & access control (do first)

### 1.1 Sign in — happy path
- **Action:** Sign in as **CEO** (per §0.3).
- **Expected:** You land on the **Dashboard**. The left sidebar shows: Dashboard, Quotations, Proforma, Invoices, Organizations, Purchase Orders, Vendor Bills, Payments, GST, Approvals, Settings.
- ☐ Pass ☐ Fail

### 1.2 Wrong code is rejected
- **Action:** Sign out. On `/login`, enter the CEO email, Send code, then type `000000` (wrong).
- **Expected:** Error toast "Incorrect code" (or similar); you are **not** signed in.
- ☐ Pass ☐ Fail

### 1.3 Magic link option appears
- **Action:** On `/login`, enter an email and click **"Email me a magic link instead."**
- **Expected:** Toast "Magic link sent." (You don't have to complete it — just confirm no crash.)
- ☐ Pass ☐ Fail

### 1.4 Role-based menu — each role sees only what it should
Sign in as each role and confirm the sidebar:

| Role | Should SEE | Should NOT see |
|------|-----------|----------------|
| CEO | All items incl. **Settings**, **Approvals** | — |
| Accountant | Sales, Organizations, Purchase Orders, Vendor Bills, Payments, GST | Settings, Approvals |
| Engineer | Full ERP + **Approvals** | Settings |
| Sales | Dashboard, Quotations, Proforma, Invoices, Organizations | Purchase Orders, Vendor Bills, Payments, GST, Settings, Approvals |
| Client | **My Orders** only | Everything else |

- ☐ Pass ☐ Fail (CEO)  ☐ Pass ☐ Fail (Accountant)  ☐ Pass ☐ Fail (Engineer)  ☐ Pass ☐ Fail (Sales)  ☐ Pass ☐ Fail (Client)

### 1.5 Direct-URL guard (permissions can't be bypassed by typing a URL)
- **Action:** Sign in as **Sales**. In the address bar go to `<APP>/settings/users`, then `<APP>/purchase-orders`, then `<APP>/payments`.
- **Expected:** You are blocked / redirected to the dashboard (or shown a "no permission" message) — Sales must not reach Settings, Purchasing, or Payments.
- ☐ Pass ☐ Fail

### 1.6 Client is locked to the portal
- **Action:** Sign in as **Client**. Try `<APP>/dashboard`, `<APP>/organizations`, `<APP>/sales/quotations`.
- **Expected:** You're redirected to **My Orders** (`/portal/customer`); the client cannot see internal pages.
- ☐ Pass ☐ Fail

---

## 2. CEO / Accountant — Organizations & Contacts

> Sign in as **CEO** (or Accountant) for this section.

### 2.1 Organizations list
- **Action:** Click **Organizations**.
- **Expected:** A table with "Ansh Kumar Enterprises". Filter chips **All / Customers / Vendors**, a search box, a **Show inactive** toggle, and a **New organization** button.
- ☐ Pass ☐ Fail

### 2.2 Filters & search
- **Action:** Click **Customers** chip, then **Vendors**, then **All**. Type "Ansh" in search → Search.
- **Expected:** Customers shows the demo org (it has a blue "Customer" badge); Vendors shows none (no vendor yet); search finds it.
- ☐ Pass ☐ Fail

### 2.3 Create a Customer organization
- **Action:** **New organization**. Fill: Legal name `Acme Test Pvt Ltd`, tick **Customer**, GSTIN leave blank (or a valid 15-char GSTIN if you have one), Billing address (line1, city, **state code 27** for Maharashtra = inter-state, pincode 400001). Save.
- **Expected:** Saved; back on the list; "Acme Test Pvt Ltd" appears with a Customer badge. **Place of supply** was auto-derived (Maharashtra/27) — check on the edit screen.
- ☐ Pass ☐ Fail

### 2.4 Create a company that is BOTH customer and vendor
- **Action:** New organization `Dual Traders`, tick **both** Customer and Vendor. Notice extra sections appear: **Commercial (customer terms)** when Customer is ticked, **Vendor Terms** (MSME, TDS section, bank details) when Vendor is ticked. Fill billing address (state code 36 = Telangana = intra-state). Save.
- **Expected:** Saved; appears under both Customers and Vendors filters, with both badges.
- ☐ Pass ☐ Fail

### 2.5 Organization detail — Tabs
- **Action:** Open "Ansh Kumar Enterprises". Confirm there are **two tabs: Details** and **Contacts (1)**.
- **Expected:** Details shows the editable form; Contacts shows the contact "Ansh Kumar" with a **Primary** badge.
- ☐ Pass ☐ Fail

### 2.6 Edit organization
- **Action:** On **Details**, change Trade name to `AK Enterprises`, Save.
- **Expected:** "Organization saved" toast; change persists (reopen to confirm).
- ☐ Pass ☐ Fail

### 2.7 Contacts — add, edit, primary
- **Action:** On **Contacts** tab → "Add a contact": name `Priya Sharma`, email `priya.test@example.com`, phone, designation `Accounts`, tick **Primary**. Save. Then **Edit** the original "Ansh Kumar" contact and change the phone. 
- **Expected:** Both contacts listed. Setting Priya as Primary moves the **Primary** badge to Priya (only one primary at a time). Edits save.
- ☐ Pass ☐ Fail

### 2.8 Contact deactivate / activate
- **Action:** Deactivate "Ansh Kumar" contact → it shows an **Inactive** badge and an **Activate** button. Click **Activate**.
- **Expected:** Toggles inactive ↔ active correctly.
- ☐ Pass ☐ Fail

### 2.9 Organization deactivate / activate + Show inactive
- **Action:** On `Acme Test Pvt Ltd` Details tab, click **Deactivate organization** (confirm). Go back to the list — it's gone. Toggle **Show inactive** → it reappears with an **Inactive** badge. Open it → **Activate organization**.
- **Expected:** Deactivate hides it from the default list; Show inactive reveals it; Activate restores it.
- ☐ Pass ☐ Fail

### 2.10 Old URLs redirect (we merged Customers + Vendors)
- **Action:** Type `<APP>/customers` then `<APP>/vendors` in the address bar.
- **Expected:** Both redirect to the **Organizations** page (customers→?role=customer, vendors→?role=supplier).
- ☐ Pass ☐ Fail

---

## 3. Sales lifecycle — the big end-to-end test ⭐

> This is the most important flow. Do it carefully. You'll need **two browsers**: one as **Sales/CEO** (internal), one as **Client** (customer portal). Use the demo customer **Ansh Kumar Enterprises** (contact `anshkumar6400@gmail.com`).

### 3.1 Create a quotation — and confirm NO email is sent on creation
- **Action (as Sales):** Quotations → **New Quotation**. Pick organization **Ansh Kumar Enterprises**; a **Contact** dropdown appears — pick **Ansh Kumar**. Add a line: Description `PCB design — 2 layer`, HSN/SAC `998342`, Qty `1`, Rate `50000`, GST `18%`. Click **Save**.
- **Expected:**
  - The **GST type** chip shows **Intra-state (CGST + SGST)** (customer is Telangana/36, same as us). Totals compute (₹50,000 + 18% = ₹59,000).
  - Saves and opens the quotation with a **Draft** badge.
  - **No email arrives** at `anshkumar6400@gmail.com` yet (creation does not notify). ✔ This is the new behavior.
- ☐ Pass ☐ Fail

### 3.2 Form validation shows real errors (no silent failures)
- **Action:** New Quotation → pick org + contact, add a line but **clear the HSN/SAC**, Save.
- **Expected:** A visible inline error on the HSN field (and the toast). You are **not** told "fix the highlighted errors" with nothing highlighted.
- ☐ Pass ☐ Fail

### 3.3 Contact is required
- **Action:** New Quotation, pick an organization but **don't** pick a contact, add a valid line, Save.
- **Expected:** A visible "Select a contact" error (the doc cannot be saved without a contact). If the org has no contacts, you see a notice telling you to add one first.
- ☐ Pass ☐ Fail

### 3.4 Send the quotation — this is what actually emails the customer
- **Action (Sales):** Open the draft quotation → click **Send to Customer**.
- **Expected:** Status becomes **Sent**. **Now** an email arrives at `anshkumar6400@gmail.com` — subject references the quotation, with an **Accept Quotation** button/link.
- ☐ Pass ☐ Fail

### 3.5 Re-send works
- **Action (Sales):** On the same (now Sent) quotation, click **Send / Re-send to Customer** again.
- **Expected:** No error; a fresh email arrives. (Previously this silently did nothing — confirm it works now.)
- ☐ Pass ☐ Fail

### 3.6 Customer accepts → proforma is auto-created AND auto-sent
- **Action (as Client, second browser):** Sign in as Client → **My Orders** → **Quotations** tab → find the quotation → click **Accept**. *(Alternatively, click the "Accept Quotation" link in the email.)*
- **Expected:**
  - The quotation shows **Accepted** in the portal.
  - **Automatically**, a new **Proforma** is created on the internal side (check as Sales: Proforma list shows a new proforma linked to this customer), and a **new email arrives** at the inbox with a **Pay Advance** link. You did **not** have to click "Convert to Proforma."
- ☐ Pass ☐ Fail

### 3.7 Proforma shows amount due
- **Action (Sales):** Open the new proforma. Look at the header.
- **Expected:** It shows **Total ₹59,000 · Paid ₹0 · Due ₹59,000**. Status **Sent**. There is a **Record Payment** button (not the old "Mark Advance Received").
- ☐ Pass ☐ Fail

### 3.8 Record a PARTIAL payment (manual)
- **Action (Sales):** Click **Record Payment**. A modal opens. Enter amount `20000`, date today, method `bank_transfer`, Save.
- **Expected:**
  - Modal closes, toast success.
  - Header now shows **Paid ₹20,000 · Due ₹39,000**. Status **Advance Received**.
  - The proforma did **NOT** convert to an invoice (it's only partially paid).
- ☐ Pass ☐ Fail

### 3.9 Overpayment is blocked
- **Action (Sales):** **Record Payment** again, enter `999999` (more than the ₹39,000 due), Save.
- **Expected:** Clear error like "Payment amount exceeds amount due." No payment recorded.
- ☐ Pass ☐ Fail

### 3.10 Amount due shows in the lists and the customer portal
- **Action:** As Sales, open the **Proforma list** — the row shows a **Due** amount (₹39,000). As Client, open **My Orders → Proformas** — it shows the **amount due** and a Pay button for the remaining balance.
- ☐ Pass ☐ Fail

### 3.11 Pay the remaining balance online → invoice auto-created + sent
- **Action (as Client):** My Orders → Proformas → **Pay** the pending proforma. On the pay page you'll verify an OTP (sent to the contact email/phone), then see **Total / Paid so far / Amount due** and an **amount field defaulting to the balance (₹39,000)**. Pay the full balance using Razorpay **test** card (e.g. card `4111 1111 1111 1111`, any future expiry, any CVV, any name).
- **Expected:**
  - Payment succeeds; the pay page shows **Paid in full** / zero balance.
  - **Automatically**, a **Tax Invoice** is created on the internal side (check as Accountant: Invoices list shows a new invoice for this customer) and a **new email** arrives. You did **not** click "Convert to Tax Invoice."
  - The proforma shows **Paid ₹59,000 · Due ₹0**.
- ☐ Pass ☐ Fail

### 3.12 Partial online payment (optional, repeat with a different doc)
- **Action:** Create + send another proforma; on the pay page, change the amount field to a **partial** value (e.g. half the balance) and pay. 
- **Expected:** Only that amount is recorded; balance updates; no invoice yet (not fully paid). A second payment for the rest then triggers the invoice.
- ☐ Pass ☐ Fail

### 3.13 Tax invoice — submit / IRN
- **Action (as Accountant/CEO):** Open the auto-created **Tax Invoice** (it's a **Draft**). Click **Submit Invoice** (finalizes it; an e-invoice IRN is generated asynchronously).
- **Expected:** Status → **Submitted**. (IRN may be pending/retried depending on NIC sandbox config — note whatever it shows.)
- ☐ Pass ☐ Fail

### 3.14 Reject path
- **Action:** Create + send a new quotation, then as Client **Decline/Reject** it from the portal.
- **Expected:** Quotation shows **Rejected**; no proforma is created.
- ☐ Pass ☐ Fail

### 3.15 Manual convert still available (override)
- **Action (Sales):** On an **Accepted** quotation, confirm a **Convert to Proforma** button still exists; on an advance-received proforma, **Convert to Tax Invoice** exists. (These are manual overrides; the auto-path covers the normal case.)
- ☐ Pass ☐ Fail

---

## 4. Items (product/service master)

> Sign in as **CEO / Accountant / Engineer**.

### 4.1 List & create
- **Action:** **Items** → New. Create a service: name `PCB Assembly`, type `service`, HSN/SAC `998342`, default rate `1000`, GST `18%`, business unit `EMS`. Save.
- **Expected:** Item saved and listed with a unique code.
- ☐ Pass ☐ Fail

### 4.2 Edit
- **Action:** Open the item, change the default rate, Save.
- **Expected:** Persists.
- ☐ Pass ☐ Fail

---

## 5. Procurement (CEO / Accountant / Engineer)

> First create a **Vendor** organization (Organizations → New → tick Vendor; fill Vendor Terms: TDS section e.g. `194C`, bank details; billing address). Add a contact for it.

### 5.1 Purchase Order — create
- **Action:** **Purchase Orders** → New. Pick the vendor organization, add a line (description, HSN, qty, rate, GST), Save.
- **Expected:** PO created with a number; totals computed; status Draft.
- ☐ Pass ☐ Fail

### 5.2 Purchase Order — approval threshold (> ₹50,000)
- **Action:** Create a PO whose total exceeds **₹50,000**.
- **Expected:** It requires approval (an approval record is created; CEO/Engineer get a push/notification). The PO shows a "pending approval" state.
- ☐ Pass ☐ Fail

### 5.3 Approvals (CEO / Engineer only)
- **Action:** Sign in as **CEO** → **Approvals** → open the pending PO approval → **Approve** (or Reject).
- **Expected:** Decision recorded; PO status updates. (As **Sales**, confirm Approvals is not even visible.)
- ☐ Pass ☐ Fail

### 5.4 GRN (goods receipt)
- **Action:** On an approved/sent PO, open **Receive / GRN** (`/purchase-orders/<id>/grn/new`) and record receipt.
- **Expected:** GRN saved; PO reflects received quantities.
- ☐ Pass ☐ Fail

### 5.5 Vendor Bill
- **Action:** **Vendor Bills** → New. Pick the vendor, optionally link the PO, add lines + bill number + dates, Save.
- **Expected:** Bill created; TDS/MSME logic visible where applicable; status Draft.
- ☐ Pass ☐ Fail

### 5.6 Vendor Payment (with TDS)
- **Action:** **Payments** → New. Record a payment to the vendor against the bill; choose payment mode; observe TDS section/amount.
- **Expected:** Payment recorded; net = gross − TDS; bill paid/partly-paid status updates.
- ☐ Pass ☐ Fail

---

## 6. Finance & compliance

### 6.1 GST page
- **Action (Accountant/CEO):** Open **GST**.
- **Expected:** GSTR-style summaries (output tax from sales, input tax, etc.) render without error. Spot-check a number against an invoice you created.
- ☐ Pass ☐ Fail

### 6.2 Bank reconciliation
- **Action:** Open **Bank Reconcile** (`/bank-reconcile`). Upload a bank statement CSV (Kotak format) if you have a sample.
- **Expected:** Rows parse and display; matching UI appears. (If you have no CSV, just confirm the page loads and the upload control is present.)
- ☐ Pass ☐ Fail

### 6.3 Audit log
- **Action (CEO):** Open **Audit Log** (`/audit-log`).
- **Expected:** Recent actions appear (e.g. the quotation/payment events you just generated), with actor + timestamp.
- ☐ Pass ☐ Fail

---

## 7. Settings (CEO only)

> Sign in as **CEO** → **Settings**. Open each sub-page, confirm it loads, change one harmless field, Save, and confirm it persists (reload). If "Settings locked" is on, note that saving is intentionally blocked.

| Sub-page | URL | Check | ☐ |
|----------|-----|-------|---|
| Company | `/settings/company` | Legal name / CIN / PAN show; edit a field, save | ☐ |
| GST | `/settings/gst` | GSTIN, place of supply | ☐ |
| Banking | `/settings/banking` | Bank account details | ☐ |
| Branding | `/settings/branding` | Logo / colours | ☐ |
| Letterhead | `/settings/letterhead` | Letterhead config | ☐ |
| Numbering | `/settings/numbering` | Document number prefixes/sequences | ☐ |
| Defaults | `/settings/defaults` | Default terms, payment days | ☐ |
| Tax | `/settings/tax` | Tax rates / TDS | ☐ |
| Contact | `/settings/contact` | Company contact info | ☐ |
| Notifications | `/settings/notifications` | Channel toggles (email/SMS/push) | ☐ |
| Opening balances | `/settings/opening-balances` | FY opening balances | ☐ |
| API keys | `/settings/api-keys` | Razorpay / HF / SMS keys present (masked) | ☐ |
| Users & roles | `/settings/users` | See §7.1 | ☐ |

### 7.1 User management
- **Action (CEO):** **Settings → Users**. Add a user (email + role), change an existing user's role, toggle a user Active/Inactive.
- **Expected:** New user appears; role changes save; toggling active works. New users can then sign in via OTP.
- ☐ Pass ☐ Fail

---

## 8. Customer portal (sign in as **Client** = `anshkumar6400@gmail.com`)

### 8.1 Overview
- **Action:** Open **My Orders**.
- **Expected:** Header shows the company name; tabs: **Overview, Quotations, Proformas, Invoices, Payments**. Overview shows counts (open quotations, pending payments, invoices, total billed) reflecting your test data.
- ☐ Pass ☐ Fail

### 8.2 Quotations tab
- **Expected:** Lists quotations; pending ones have **Accept / Decline** buttons; past ones show history.
- ☐ Pass ☐ Fail

### 8.3 Proformas tab — amount due
- **Expected:** Each proforma shows the **amount due** (not just the total) and a **Pay** button for the balance; fully-paid ones move to "Completed."
- ☐ Pass ☐ Fail

### 8.4 Invoices tab
- **Expected:** Tax invoices listed; a **Download** link appears when a PDF is available.
- ☐ Pass ☐ Fail

### 8.5 Payments tab
- **Expected:** Lists the payments you recorded (partial + full), with amounts and dates that add up correctly.
- ☐ Pass ☐ Fail

### 8.6 Privacy — customer sees only their own company
- **Action:** Confirm the portal shows only **Ansh Kumar Enterprises** documents (no other org's data).
- ☐ Pass ☐ Fail

---

## 9. Vendor portal & CA portal

### 9.1 Vendor portal
- **Action:** Sign in as **Vendor** (`anshkumar6400+vendor@gmail.com`) → it should land on the vendor portal (`/portal/vendor`).
- **Expected:** Vendor sees their POs / bills / payments (their own data only); no internal pages.
- ☐ Pass ☐ Fail

### 9.2 CA portal (if used)
- **Action:** Visit `<APP>/portal/ca` (the CA/accountant external view).
- **Expected:** Loads a read-only compliance view (or note if it's not in use).
- ☐ Pass ☐ Fail

---

## 10. Cross-cutting checks

### 10.1 Mobile / responsive
- **Action:** On a **phone browser**, repeat §3.1 (create a quotation) and §8 (customer portal).
- **Expected:** Forms and tables are usable on a narrow screen (line items become cards; no horizontal-scroll traps).
- ☐ Pass ☐ Fail

### 10.2 PWA / push notifications
- **Action:** On the phone, open the app, "Add to home screen." Sign in as CEO, allow notifications. Trigger a notifiable event (e.g. create a > ₹50k PO that needs approval).
- **Expected:** The app installs as a PWA; a push notification arrives for the approval. (If push isn't configured in this environment, note it.)
- ☐ Pass ☐ Fail

### 10.3 Sign out
- **Action:** Sign out from any role.
- **Expected:** Returns to `/login`; protected pages are no longer reachable (try the back button → should not show cached private data).
- ☐ Pass ☐ Fail

### 10.4 Empty states
- **Action:** Note any list that is empty (e.g. Vendors before you create one).
- **Expected:** A friendly "nothing here yet" message + a relevant "create" link, not a blank page or error.
- ☐ Pass ☐ Fail

---

## 11. Regression watch-list (things we recently changed — verify extra carefully)
- ☐ Creating a quotation/proforma sends **no** email; only **Send to Customer** emails. (§3.1, §3.4)
- ☐ Accepting a quotation **auto-creates and sends** a proforma. (§3.6)
- ☐ Proforma **Record Payment** modal records **partial** amounts; **amount due** is shown on the doc, lists, and portal. (§3.7–3.10)
- ☐ Full payment **auto-creates and sends** a tax invoice (as a Draft you can then Submit for IRN). (§3.11, §3.13)
- ☐ Overpayment is blocked everywhere (manual + online). (§3.9)
- ☐ Customers/Vendors are unified under **Organizations**; old `/customers` and `/vendors` URLs redirect. (§2.10)
- ☐ Org detail has **Details / Contacts tabs**, plus **activate/deactivate** for orgs and contacts, and a **Show inactive** filter. (§2.5–2.9)
- ☐ Sales line items are **free-text** (no "select an item" requirement); validation errors are **visible** (no silent "fix highlighted errors"). (§3.2)

---

## Bug report template (copy one per issue)

```
BUG #__
Title:           <one line>
Severity:        Blocker / Major / Minor / Cosmetic
Role:            <which login>
Page / URL:      <APP>/...
Steps:
  1.
  2.
  3.
Expected:        <what should happen>
Actual:          <what happened>
Screenshot:      <attach>
Console errors:  <open DevTools (F12) → Console → paste any red errors>
```

---

## Results summary (fill at the end)

| Section | Pass | Fail | Notes |
|---------|------|------|-------|
| 1. Auth & access | | | |
| 2. Organizations & contacts | | | |
| 3. Sales lifecycle ⭐ | | | |
| 4. Items | | | |
| 5. Procurement | | | |
| 6. Finance & compliance | | | |
| 7. Settings | | | |
| 8. Customer portal | | | |
| 9. Vendor / CA portal | | | |
| 10. Cross-cutting | | | |
| 11. Regression watch-list | | | |

**Overall verdict:** ☐ Ready to ship ☐ Ship with minor bugs ☐ Not ready (blockers found)

> Tester: ________________   Date: ____________   Build/commit: ____________
