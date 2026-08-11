# Install rapidcircuitry_core on Frappe Cloud

## Prerequisites

- A Frappe Cloud account at https://frappecloud.com
- A **private bench** (not shared hosting) — required for custom apps
- ERPNext v15 already installed on your site
- `india_compliance` app installed (see Step 1)

---

## Step 1: Install india_compliance

If not already present:

1. Frappe Cloud dashboard -> your bench -> **Apps** tab -> **Add App**
2. Search for `india_compliance` or paste the GitHub URL:
   `https://github.com/resilient-tech/india-compliance`
3. Select branch `version-15` and click **Install**.
4. Go to **Sites** -> your site -> **Apps** -> install `india_compliance` on the site.

---

## Step 2: Push this repo to GitHub

`rapidcircuitry_core` must live in a GitHub repository (public or private).

```bash
cd /path/to/apps/erpnext-custom
git init
git add .
git commit -m "feat: initial rapidcircuitry_core scaffold"
git remote add origin https://github.com/YOUR_ORG/rapidcircuitry-core.git
git push -u origin main
```

If the repo is **private**, grant Frappe Cloud's GitHub App read access:
Frappe Cloud -> Settings -> GitHub -> Configure -> select the repo.

---

## Step 3: Add the app to your bench

1. Frappe Cloud dashboard -> your bench -> **Apps** -> **Add App**
2. Enter the GitHub repo URL and select branch `main`.
3. Click **Add App**. Frappe Cloud clones it and runs `pip install`.

---

## Step 4: Install the app on your site

1. Frappe Cloud -> **Sites** -> your site -> **Apps** tab
2. Find `Rapid Circuitry Core` in the available list.
3. Click **Install**. Frappe Cloud runs `bench install-app rapidcircuitry_core`
   and `bench migrate` automatically.

---

## Step 5: Set required site config keys

In Frappe Cloud dashboard -> Sites -> your site -> **Config** tab, add:

| Key | Value |
|-----|-------|
| `frappe_webhook_secret` | Random 32-byte hex (generate below) |
| `nextjs_base_url` | `https://accounting.rapidcircuitry.com` |

Generate a secret locally:
```bash
python3 -c "import secrets; print(secrets.token_hex(32))"
```

Or via SSH bench access:
```bash
bench set-config -s <site-name> frappe_webhook_secret <value>
bench set-config -s <site-name> nextjs_base_url https://accounting.rapidcircuitry.com
```

---

## Step 6: Configure GST Settings

1. ERPNext Desk -> **GST Settings**
2. GSTIN: `36AAJCC4328F1ZR`
3. IRP provider: NIC (`https://einvoice1.gst.gov.in`) — free, recommended primary
4. Enter NIC username / password from your e-invoice portal registration
5. Enable **E-Invoice** only after Caropet AATO crosses Rs 5 cr
   (set `eInvoiceApplicable: true` in `config/company.json` as a reminder flag)

---

## Step 7: Verify installation

In ERPNext Desk after install:

- Module list -> **Rapid Circuitry Core** visible
- DocTypes accessible: Project Plus, BOM Version, BOM Line, Engineering Milestone,
  PCB Stackup, Time Entry Plus, Project Expense
- Print Formats registered: Rapid Circuitry Tax Invoice, Proforma, Quotation,
  Purchase Order, Delivery Challan, Credit Note, Debit Note, Payment Receipt, Export Invoice
- Letter Head: **Rapid Circuitry** set as default
- Custom Fields visible on Sales Invoice (IRN, IRN Status), Customer (Credit Limit),
  Supplier (MSME flag, TDS Section)

---

## Updating the app

After pushing new commits to `main` on GitHub:

1. Frappe Cloud -> bench -> Apps -> `rapidcircuitry_core` -> **Update**
2. Frappe Cloud pulls the latest commit and runs `bench migrate`.

For hotfixes with SSH access:
```bash
cd ~/frappe-bench
bench update --pull --patch --build --restart
```

---

## Rollback

1. Revert the bad commit on `main` branch.
2. Frappe Cloud -> Update -> deploy the reverted commit.
3. If schema changes were applied, add a rollback patch to
   `rapidcircuitry_core/patches.txt` and run `bench migrate`.
