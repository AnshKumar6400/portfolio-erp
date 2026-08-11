# rapidcircuitry_core — Frappe v15 Custom App

Caropet Technologies Private Limited / **RAPID CIRCUITRY**
PCB-specific DocTypes, print formats, and webhooks layered on top of ERPNext v15 + india_compliance.

---

## What this app adds

| Area | DocTypes / Features |
|------|---------------------|
| Project tracking | `Project Plus`, `Engineering Milestone`, `PCB Stackup` |
| BOM versioning | `BOM Version` (submittable), `BOM Line` (child) |
| Time & expense | `Time Entry Plus`, `Project Expense` |
| Print formats | Tax Invoice, Proforma, Quotation, PO, Delivery Challan, Credit/Debit Note, Payment Receipt, Export Invoice |
| Letter head | Rapid Circuitry branded letter head |
| Compliance hooks | Sales Invoice `on_submit` -> IRN generation; daily GSTR-2B sync |
| Webhooks | Signed HMAC-SHA256 dispatcher to Next.js backend |
| Custom fields | IRN tracking on Sales Invoice; credit limit on Customer; MSME flag on Supplier |

---

## Dependencies

```
frappe           >= 15.0.0
erpnext          >= 15.0.0
india_compliance >= 1.0.0
```

---

## Install on Frappe Cloud

1. Open your Frappe Cloud site dashboard -> **Apps** -> **Install Custom App**.
2. Provide the Git URL of this repository and branch `main`.
3. Frappe Cloud will run `bench get-app` and `bench install-app rapidcircuitry_core` automatically.
4. Alternatively, use the Frappe Cloud CLI:

```bash
# Install india_compliance first if not already present
bench get-app india_compliance https://github.com/resilient-tech/india-compliance
bench install-app india_compliance

# Then install this app
bench get-app rapidcircuitry_core <git-url>
bench install-app rapidcircuitry_core
```

---

## Local development with bench

### Prerequisites

- Python 3.11+
- Node 18+ (for Frappe assets)
- `bench` CLI installed (`pip install frappe-bench`)
- A running Frappe v15 bench with ERPNext + india_compliance

### Steps

```bash
# 1. Clone into the bench's apps folder
cd ~/frappe-bench
bench get-app rapidcircuitry_core /path/to/this/repo

# 2. Install on your site
bench --site yoursite.localhost install-app rapidcircuitry_core

# 3. Migrate (creates/updates DocType tables)
bench --site yoursite.localhost migrate

# 4. Build assets
bench build --app rapidcircuitry_core

# 5. Restart
bench restart
```

### Running tests

```bash
bench --site yoursite.localhost run-tests --app rapidcircuitry_core
```

---

## Environment variables / site config

Set these in `sites/yoursite/site_config.json` or via `bench set-config`:

```json
{
  "frappe_webhook_secret": "<random-32-byte-hex>",
  "nextjs_base_url": "https://accounting.rapidcircuitry.com"
}
```

---

## Naming series

Defined in `rapidcircuitry_core/naming_series.py` and synced via the `after_install` hook.
All prefixes and padding are driven from `/config/company.json -> documentSeries`.

| Document | Series |
|----------|--------|
| Sales Invoice | `RC/2026-27/.####` |
| Proforma | `PI/2026-27/.####` |
| Quotation | `QT/2026-27/.####` |
| Purchase Order | `PO/2026-27/.####` |
| Delivery Challan | `DC/2026-27/.####` |
| Credit Note | `CN/2026-27/.####` |
| Debit Note | `DN/2026-27/.####` |
| Payment Entry | `RCT/2026-27/.####` |
| Export Invoice | `EX/2026-27/.####` |
| Project Plus | `PRJ-{customer}-.####` |

---

## india_compliance integration

This app does **not** re-implement GST logic. It relies on `india_compliance` for:

- GSTIN auto-validation and place-of-supply derivation
- IRN generation via NIC IRP (primary) triggered in `hooks.py -> doc_events -> Sales Invoice -> on_submit`
- GSTR-1 / 3B / 9 JSON export
- GSTR-2B fetch and reconciliation

Install india_compliance:

```bash
bench get-app india_compliance https://github.com/resilient-tech/india-compliance
bench install-app india_compliance
```

After install, configure IRP credentials under **GST Settings** in ERPNext.

---

## Security

- Webhook payloads are signed with `HMAC-SHA256(payload_bytes, FRAPPE_WEBHOOK_SECRET)`.
- The signature is sent in the `X-RapidCircuitry-Signature` header (hex digest).
- The Next.js receiver must verify this header before processing any event.
- Never commit `.env` files or `site_config.json` to source control.
