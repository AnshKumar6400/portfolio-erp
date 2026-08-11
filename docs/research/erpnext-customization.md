# ERPNext v15 + Frappe Cloud Customization Reference

**Researched**: 2026-05-09. Sources cited inline + listed at end.
**Context**: Caropet Technologies Pvt Ltd (RAPID CIRCUITRY brand), GSTIN 36AAJCC4328F1ZR. Hybrid stack — ERPNext v15 on Frappe Cloud + Next.js 15 on Vercel + FastAPI/WeasyPrint pdf-svc. Custom app at `apps/erpnext-custom/` (Frappe app name `erpnext_custom`). 

---

## 1. Frappe v15 custom app structure

```bash
cd ~/frappe-bench
bench new-app erpnext_custom \
    --description "Caropet RAPID CIRCUITRY customizations" \
    --publisher "Caropet Technologies Pvt Ltd" \
    --email "aditya@rapidcircuitry.com" \
    --license "Proprietary"
bench --site dev.localhost install-app erpnext_custom
```

Tree:

```
apps/erpnext-custom/
├── pyproject.toml          # Replaces setup.py since v15
├── requirements.txt
├── README.md
├── license.txt
├── erpnext_custom/
│   ├── __init__.py         # __version__ = "0.0.1"
│   ├── hooks.py            # Single file controlling lifecycle, events, jobs, jinja
│   ├── modules.txt         # One module name per line
│   ├── patches.txt         # Schema migrations
│   ├── public/{css,js,images}/
│   ├── config/{desktop.py,docs.py}
│   ├── templates/pages/    # Jinja templates for portal pages
│   ├── www/                # File-system routed web pages
│   ├── caropet_project/    # Module dir maps to modules.txt entry
│   │   └── doctype/project_plus/
│   │       ├── project_plus.json   # DocType schema
│   │       ├── project_plus.py     # Controller (extends Document)
│   │       ├── project_plus.js     # Client form script
│   │       └── test_project_plus.py
│   ├── fixtures/           # JSON dumps of seeded records
│   ├── api/                # Whitelisted REST methods
│   └── overrides/          # Subclasses for override_doctype_class
```

### hooks.py — key entries

```python
app_name = "erpnext_custom"
app_title = "Caropet ERPNext Customizations"
app_publisher = "Caropet Technologies Pvt Ltd"
app_version = "0.0.1"
required_apps = ["frappe/erpnext", "resilient-tech/india-compliance"]

doctype_js = {
    "Sales Invoice": "public/js/sales_invoice.js",
    "Project": "public/js/project_plus_inject.js",
}

doc_events = {
    "Sales Invoice": {
        "on_submit": "erpnext_custom.api.invoice.notify_nextjs",
        "validate":  "erpnext_custom.api.invoice.enforce_doc_series",
    },
    "Project Plus": {
        "after_insert": "erpnext_custom.api.project.broadcast_created",
    },
    "*": {
        "on_change": "erpnext_custom.api.audit.write_audit_log",
    },
}

scheduler_events = {
    "hourly": ["erpnext_custom.tasks.retry_failed_irn"],
    "daily":  ["erpnext_custom.tasks.fetch_gstr2b"],
    "cron":   {"15 02 * * *": ["erpnext_custom.tasks.archive_audit"]},
}

override_doctype_class = {
    "Project": "erpnext_custom.overrides.project.ProjectPlus"
}

permission_query_conditions = {
    "Project Plus": "erpnext_custom.permissions.project_query"
}
has_permission = {
    "Project Plus": "erpnext_custom.permissions.project_has_permission"
}

fixtures = [
    {"dt": "Custom Field", "filters": [["module", "=", "Caropet Project"]]},
    {"dt": "Property Setter", "filters": [["module", "=", "Caropet Project"]]},
    "Letter Head",
    {"dt": "Print Format", "filters": [["name", "in", ["RC Tax Invoice", "RC Proforma"]]]},
    "Workflow",
    "Role",
]

jinja = {
    "methods": ["erpnext_custom.utils.jinja.amount_in_indian_words",
                "erpnext_custom.utils.jinja.qr_irn_signed_data"],
    "filters": ["erpnext_custom.utils.jinja.format_inr"],
}
```

### DocType JSON schema

```json
{
  "doctype": "DocType",
  "name": "BOM Version",
  "module": "Caropet Engineering",
  "custom": 0,
  "is_submittable": 1,
  "track_changes": 1,
  "track_seen": 1,
  "naming_rule": "By \"Naming Series\" field",
  "autoname": "naming_series:",
  "title_field": "version_label",
  "engine": "InnoDB",
  "fields": [
    { "fieldname": "naming_series", "fieldtype": "Select",
      "options": "BOMV-.YYYY.-.####", "default": "BOMV-.YYYY.-.####" },
    { "fieldname": "project_plus", "fieldtype": "Link", "options": "Project Plus",
      "reqd": 1, "in_list_view": 1 },
    { "fieldname": "kind", "fieldtype": "Select", "options": "EBOM\nMBOM", "reqd": 1 },
    { "fieldname": "revision", "fieldtype": "Data", "reqd": 1 },
    { "fieldname": "parent_version", "fieldtype": "Link", "options": "BOM Version" },
    { "fieldname": "lines", "fieldtype": "Table", "options": "BOM Line" }
  ],
  "permissions": [
    { "role": "Caropet Engineer",   "read": 1, "write": 1, "create": 1, "submit": 1 },
    { "role": "Caropet PM",         "read": 1, "write": 1, "create": 1, "submit": 1, "amend": 1 },
    { "role": "Caropet Accountant", "read": 1 }
  ]
}
```

Naming rules in v15: `Set by user`, `By "Naming Series" field` (`autoname: "naming_series:"`), `By fieldname` (`autoname: "field:project_code"`), `Expression` (`RC-.YYYY.-.#####`), `Random`, `Autoincrement`. v15 deprecates user-defined `naming_series` Select fields named exactly `naming_series` on Custom DocTypes — use `custom_naming_series` if creating via Customize Form.

---

## 2. Recommended custom DocTypes

### Project Plus — extend standard Project

Subclass core Project via `override_doctype_class`; add fields via Custom Field fixtures.

```python
# overrides/project.py
from erpnext.projects.doctype.project.project import Project

class ProjectPlus(Project):
    def validate(self):
        super().validate()
        if self.project_type_caropet == "EMS" and not self.bom_version:
            frappe.throw("EMS projects require a linked BOM Version")
```

Custom Fields (fixture-managed):

| fieldname | type | options |
|---|---|---|
| `project_type_caropet` | Select | `DESIGN\nEMS\nCONSULTING`, reqd, in_list_view |
| `billing_mode` | Select | `Fixed\nT&M\nMilestone`, reqd |
| `customer_gstin` | Data | fetch_from `customer.gstin`, read_only |
| `bom_version` | Link | options `BOM Version` |
| `business_unit` | Link | options `Cost Center`, fetch_from `company.cost_center` |
| `irp_thread_id` | Data | for IRN retry correlation |

Naming: `Expression`, `RC-PRJ-.YYYY.-.####`.

### BOM Version + BOM Line

Parent JSON above. Child:

```json
{
  "doctype": "DocType", "name": "BOM Line", "istable": 1,
  "module": "Caropet Engineering",
  "fields": [
    { "fieldname": "ref_des",     "fieldtype": "Data",          "in_list_view": 1 },
    { "fieldname": "mpn",         "fieldtype": "Data",  "reqd": 1, "in_list_view": 1 },
    { "fieldname": "manufacturer","fieldtype": "Data" },
    { "fieldname": "qty",         "fieldtype": "Float", "reqd": 1, "default": 1 },
    { "fieldname": "uom",         "fieldtype": "Link",  "options": "UOM", "default": "Nos" },
    { "fieldname": "unit_cost",   "fieldtype": "Currency" },
    { "fieldname": "alternates_json", "fieldtype": "Long Text" },
    { "fieldname": "item_link",   "fieldtype": "Link",  "options": "Item" }
  ]
}
```

Validation: enforce unique `ref_des` per parent. Use `parent_version` for EBOM→MBOM diffs (whitelisted method `bom_version.diff_against(parent)`).

### Engineering Milestone

| field | type | notes |
|---|---|---|
| `project_plus` | Link → Project Plus | reqd |
| naming auto | `RC-MS-.YYYY.-.####` | |
| `due_date` | Date | reqd, must be ≥ project.expected_start_date |
| `billing_amount` | Currency | |
| `status` | Select | `Planned\nIn Progress\nDelivered\nBilled\nCancelled` |
| `triggers_proforma` | Check | when on `status = Delivered` post `make_proforma` |

Submittable. On submit, Server Script creates Proforma Sales Invoice draft.

### PCB Stackup (child of Item for fab SKUs)

| field | type |
|---|---|
| `layers` | Int (2..32) |
| `finish` | Select (`HASL\nENIG\nOSP\nImmAg\nImmSn`) |
| `copper_weight_oz` | Float |
| `core_thickness_mm` | Float |
| `prepreg_thickness_mm` | Float |
| `controlled_impedance` | Check |

### Time Entry Plus

Prefer Custom Fields on Frappe `Timesheet Detail` (`project_plus`, `activity Select: Design\nFirmware\nReview\nMeeting`, `billable Check`) rather than a wholly new DocType — keeps Salary Slip integration intact.

### Project Expense

| field | type |
|---|---|
| `project_plus` | Link → Project Plus, reqd |
| `expense_date` | Date, default Today |
| `category` | Link → Expense Claim Type |
| `amount` | Currency, reqd |
| `currency` | Link → Currency, fetch_from `company.default_currency` |
| `gst_amount` | Currency |
| `vendor` | Link → Supplier |
| `receipt` | Attach Image |
| `reimbursable` | Check |
| `status` | Select (`Draft\nSubmitted\nApproved\nRejected\nReimbursed`) |
| `expense_claim` | Link → Expense Claim, read_only |

Naming: `Expression`, `RC-EXP-.YYYY.-.#####`.

---

## 3. Custom Print Format (letterhead)

Print Format record (`format: Jinja`, `standard: No`, `module: Caropet Project`) exported via fixtures. Letter Head record holds static logo+address.

```html
{# print_format/rc_tax_invoice.html — uses letter_head DocType #}
<style>{{ caropet_print_css }}</style>

<div class="rc-print">
  {% if letter_head %}{{ letter_head }}{% endif %}

  <div class="rc-ribbon rc-ribbon--{{ doc.naming_series_kind | lower }}">
    {% if doc.is_pos %}TAX INVOICE - CASH
    {% elif doc.is_return %}CREDIT NOTE
    {% elif doc.docstatus == 0 %}DRAFT
    {% else %}TAX INVOICE{% endif %}
  </div>

  <table class="rc-meta">
    <tr>
      <td><strong>Bill To:</strong><br>
        {{ frappe.get_doc("Address", doc.customer_address).get_display() }}<br>
        GSTIN: {{ doc.billing_address_gstin or '-' }}
      </td>
      <td>
        Invoice #: {{ doc.name }}<br>
        Date: {{ frappe.utils.formatdate(doc.posting_date, "dd-MM-yyyy") }}<br>
        PO Ref: {{ doc.po_no or '-' }}
      </td>
    </tr>
  </table>

  <table class="rc-items">
    <thead><tr><th>#</th><th>Description</th><th>HSN/SAC</th>
      <th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
    <tbody>
    {% for r in doc.items %}
      <tr><td>{{ loop.index }}</td><td>{{ r.item_name }}<br>
        <small>{{ r.description }}</small></td>
        <td>{{ r.gst_hsn_code }}</td><td>{{ r.qty }}</td>
        <td>{{ frappe.utils.fmt_money(r.rate) }}</td>
        <td>{{ frappe.utils.fmt_money(r.amount) }}</td></tr>
    {% endfor %}
    </tbody>
  </table>

  <div class="rc-amount-words">
    Amount Chargeable (in words):
    <strong>{{ amount_in_indian_words(doc.grand_total) }} only</strong>
  </div>

  {% if doc.irn %}
    <div class="rc-irn">
      <div>IRN: {{ doc.irn }}<br>
           Ack #: {{ doc.ack_no }} on {{ doc.ack_date }}</div>
      <img src="data:image/png;base64,{{ qr_irn_signed_data(doc) }}"
           class="rc-qr" alt="signed-qr"/>
    </div>
  {% endif %}

  <div class="rc-footer">{{ company.footer_text }}</div>
</div>
```

CSS Paged Media (rendered by our pdf-svc using WeasyPrint):

```css
@page { size: A4; margin: 18mm 14mm 22mm 14mm;
        @top-center { content: element(header); }
        @bottom-right { content: "Page " counter(page) " of " counter(pages); } }
.rc-items thead { display: table-header-group; }
.rc-items tr    { page-break-inside: avoid; }
.rc-irn         { page-break-inside: avoid; }
```

QR for IRN: `india_compliance` stores signed JSON in `doc.signed_qr_code`; Jinja helper base64-PNG-encodes a QR over that string. Sales Invoice carries `irn`, `signed_qr_code`, `ack_no`, `ack_date`.

pdf-svc fetches Frappe-rendered HTML and re-renders with WeasyPrint:

```python
import httpx
from weasyprint import HTML, CSS
url = f"{ERP}/api/method/frappe.www.printview.get_html_and_style"
params = {"doctype": "Sales Invoice", "name": invoice_name,
          "print_format": "RC Tax Invoice", "no_letterhead": 0}
headers = {"Authorization": f"token {API_KEY}:{API_SECRET}"}
r = httpx.get(url, params=params, headers=headers, timeout=30).json()
pdf = HTML(string=r["message"]["html"], base_url=ERP).write_pdf(
    stylesheets=[CSS(string=r["message"]["style"])])
```

Simpler when wkhtmltopdf is acceptable: `GET /api/method/frappe.utils.print_format.download_pdf?doctype=Sales+Invoice&name=RC%2F2026-27%2F0001&format=RC%20Tax%20Invoice`.

---

## 4. REST API patterns

| Endpoint | Verb | Use |
|---|---|---|
| `/api/resource/{Doctype}` | GET | List with `fields`, `filters`, `or_filters`, `order_by`, `limit_start`, `limit_page_length` |
| `/api/resource/{Doctype}` | POST | Create (JSON body) |
| `/api/resource/{Doctype}/{name}` | GET | Read one |
| `/api/resource/{Doctype}/{name}` | PUT | Update (partial) |
| `/api/resource/{Doctype}/{name}` | DELETE | Soft-delete |
| `/api/method/{module.method}` | GET/POST | Call any `@frappe.whitelist()` function |

Filters URL-encoded: `filters=[["status","=","Submitted"],["posting_date",">=","2026-04-01"]]`. Field filtering: `fields=["name","customer","grand_total"]`. Default page size 20; avoid `limit_page_length=0` in production.

Auth header: `Authorization: token API_KEY:API_SECRET`. Per-User keys via Settings > API Access > Generate Keys. For Next.js → ERPNext, use a dedicated `nextjs-bot` System User with a tightly-scoped Role.

Field mapping with Zod at the boundary:

```ts
const SalesInvoice = z.object({
  name: z.string(),
  customer: z.string(),
  posting_date: z.string(),
  grand_total: z.number(),
  irn: z.string().nullable(),
  signed_qr_code: z.string().nullable(),
});
```

### Webhooks (Frappe → Next.js)

Two ways:
- **UI Webhook DocType** — Settings > Integrations > Webhook. DocType + Event (`after_insert | on_update | on_submit | on_cancel`), URL, Webhook Secret (HMAC-SHA256 base64 in `X-Frappe-Webhook-Signature`), conditional Jinja, custom headers. Logs in Webhook Request Log.
- **hooks.py doc_events** firing a Python function calling `requests.post(...)` with our own signing.

HMAC verification on Next.js receiver:

```ts
// app/api/webhooks/erpnext/route.ts
import crypto from "node:crypto";
export async function POST(req: Request) {
  const raw = await req.text();
  const got = req.headers.get("x-frappe-webhook-signature") ?? "";
  const want = crypto.createHmac("sha256", process.env.FRAPPE_WEBHOOK_SECRET!)
                     .update(raw).digest("base64");
  if (!crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want)))
    return new Response("bad sig", { status: 401 });
  const body = JSON.parse(raw);
  await enqueueProcessing(body);
  return Response.json({ ok: true });
}
```

**Frappe webhooks have NO built-in retry** beyond the immediate attempt. Failures logged but not redelivered. We persist incoming payloads to a `webhook_inbox` table with `processed_at` + idempotency key, run a BullMQ worker. Or wrap server-side with `frappe.enqueue(retry=3)`.

---

## 5. Database access from Next.js

Frappe stores DocTypes in `tab{DocType}` tables. **Frappe Cloud uses MariaDB by default**; Postgres backend less battle-tested for `india_compliance`.

**Caropet recommendation**: stay on MariaDB for ERPNext (Frappe Cloud managed offering + `india_compliance` test matrix) AND use a separate managed Postgres for our `app_*` analytics. Different DBs, joined in application code via Next.js Server Components.

Caveats for direct reads:
1. Schema can change between Frappe versions. Don't hard-code column lists — query `tabDocField` or information_schema.
2. **Use read-only credentials.** Frappe writes go through ORM-only paths; direct writes bypass `validate`, `on_submit`, audit log.
3. Read-replica strategy on Server tier; pointed analytics queries; dedicated user.
4. Cross-DB: never join in single SQL. Wrap Frappe REST in `packages/erp/`; wrap direct Postgres in `packages/db/`. Boundary enforced.

For low-latency reads, prefer REST API (with HTTP cache) until measurements justify replication.

---

## 6. india_compliance integration (May 2026)

Repo: https://github.com/resilient-tech/india-compliance — `version-15` branch, latest tags around v15.17.0+ early 2026.

```bash
cd ~/frappe-bench
bench get-app https://github.com/resilient-tech/india-compliance --branch version-15
bench --site erp.rapidcircuitry.com install-app india_compliance
bench --site erp.rapidcircuitry.com migrate
bench restart
```

On Frappe Cloud: Bench > Apps > Add App > select `india_compliance` from Marketplace > Deploy.

Provides:
- **GSTIN validation + auto-fetch** — Customer/Supplier; UI: GST Settings > Public APIs.
- **IRN generation on Sales Invoice submit** — NIC IRP via username/password OR third-party. **Caropet uses NIC only (free)** per CEO directive. Configure: GST Settings > e-Invoice. Stores `irn`, `signed_qr_code`, `ack_no`, `ack_date`.
- **e-Way Bill** — from Sales Invoice / Delivery Note / Stock Entry > "Generate e-Waybill".
- **GSTR-1 / IFF** — GST Reports > GSTR-1; export JSON.
- **GSTR-3B** — monthly summary; reconciles ITC against GSTR-2B before filing.
- **GSTR-2B reconciliation** — Purchase Reconciliation Tool fetches 2B JSON, auto-matches Purchase Invoices, flags mismatches.

Common pitfalls:
- Multiple GST accounts per company NOT recommended — consolidate.
- HSN/SAC: 6-digit safest (4 if AATO < ₹5 cr but GSTR-1 stricter).
- Place of Supply must be set on every invoice.
- Once `eInvoiceApplicable: true`, never turn off.
- NIC IRP rate limit: 1000 req/min.
- Sandbox vs production: `gst_settings.sandbox_mode` toggle.

---

## 7. Frappe Cloud deploy + ops

Pricing (May 2026):
- Shared: $5/mo (~₹410) — eval only, no custom apps.
- **Private bench (Server tier): $20/mo (~₹1,800)** — required for our custom app. Site plan $25/mo. Total **~₹3,500–4,000/mo** all-in. Confirms ₹4,000/mo line in development plan.

Steps:
1. Sign up at https://frappecloud.com, add payment.
2. Create Bench Group `caropet-prod`, Frappe v15 + ERPNext v15 + India Compliance.
3. Push `apps/erpnext-custom` to a private GitHub repo. Bench Group > Apps > Add App > "From GitHub" > authorize > select branch.
4. Deploy bench (5–15 min build).
5. Create Site `erp.rapidcircuitry.com`, $25/mo plan, install ERPNext + India Compliance + erpnext_custom.
6. Custom domain: Site > Settings > Domains > add `erp.rapidcircuitry.com`, CNAME to `<site>.frappe.cloud`, verify, Let's Encrypt cert auto-issued.
7. Env vars / Site Config: encrypted JSON used as `frappe.conf.*`. Put `nextjs_webhook_secret`, `irp_api_key`, etc.
8. Backups: daily auto-enabled (DB + files + private files). ~30 days retention on Server tier.
9. Monitoring: Site > Insights — DB query stats, request latency, error log, slow queries. SSH on Server tier or `bench shell` via web terminal.
10. CI: pushing to connected GitHub branch creates Deploy Candidate; promote with a click. Roll back from Deploys list.

---

## 8. Migrations strategy

| Need | Choice |
|---|---|
| Single new field on stock DocType, no behavior | **Custom Field** via Customize Form. Export via fixtures |
| Change label / default / hidden / reqd of stock field | **Property Setter** via Customize Form. Same fixture pattern |
| Small logic, prototyping | **Server Script / Client Script** via UI. Promote to real Python file once stable |
| Add methods / override `validate`, `on_submit` of stock DocType | `override_doctype_class` in hooks.py |
| Entire new entity (BOM Version, Milestone) | **New Custom DocType** in our app — tracked in git |

Versioning DocType schema:
- Every JSON change → entry in `patches.txt` pointing to `erpnext_custom/patches/v0_2/rename_xxx.py`. Patches run once on `bench migrate`, must be idempotent.
- Use `frappe.reload_doc("caropet_project", "doctype", "bom_version")` in patches.
- Don't drop columns; rename via patch only when necessary.
- Pin `required_apps` to a Frappe/ERPNext minor version range; bump explicitly in PRs.

---

## 9. Webhook from Frappe → Next.js (with retry)

```python
# erpnext_custom/api/invoice.py
import frappe, requests, hmac, hashlib, base64, json

def notify_nextjs(doc, method=None):
    secret = frappe.conf.nextjs_webhook_secret
    payload = json.dumps({
        "event": "sales_invoice.submitted",
        "doctype": doc.doctype,
        "name": doc.name,
        "customer": doc.customer,
        "grand_total": doc.grand_total,
        "irn": doc.get("irn"),
        "ack_no": doc.get("ack_no"),
        "posting_date": str(doc.posting_date),
    }, separators=(",", ":")).encode()
    sig = base64.b64encode(hmac.new(secret.encode(), payload, hashlib.sha256).digest()).decode()
    try:
        requests.post(frappe.conf.nextjs_webhook_url,
                      data=payload, timeout=10,
                      headers={"Content-Type": "application/json",
                               "X-Caropet-Signature": sig,
                               "X-Caropet-Event": "sales_invoice.submitted"})
    except Exception as e:
        frappe.log_error(f"webhook failed: {e}", "nextjs webhook")
        frappe.enqueue("erpnext_custom.api.invoice.notify_nextjs",
                       queue="long", retry=3, doc=doc, method=method)
```

Receiver verifies HMAC, persists to `webhook_inbox` with idempotency key (`{doctype}:{name}:{event}`), responds 200, BullMQ worker drives downstream side effects.

---

## 10. Local dev with Frappe Bench (Docker)

```bash
git clone https://github.com/frappe/frappe_docker
cd frappe_docker
cp -R devcontainer-example .devcontainer
# Open in VS Code → "Reopen in Container"

# Inside container:
cd /workspace/development
python installer.py            # site=dev.localhost, ERPNext yes, version-15
cd frappe-bench
bench get-app https://github.com/resilient-tech/india-compliance --branch version-15
bench get-app /workspace/repo/apps/erpnext-custom    # mount monorepo path

bench --site dev.localhost install-app erpnext
bench --site dev.localhost install-app india_compliance
bench --site dev.localhost install-app erpnext_custom
bench start                   # http://dev.localhost:8000
```

Bind-mount `apps/erpnext-custom` in `.devcontainer/devcontainer.json` so monorepo edits reflect in `apps/erpnext_custom/` immediately.

Tests: `bench --site dev.localhost run-tests --app erpnext_custom`.
Schema changes: `bench --site dev.localhost migrate`.
hooks.py changes: `bench restart`.
Fixture changes: `bench --site dev.localhost export-fixtures` to round-trip into git.

---

## Sources

- https://docs.frappe.io/framework/v15/user/en/python-api/hooks
- https://docs.frappe.io/framework/v15/user/en/tutorial/create-an-app
- https://docs.frappe.io/framework/v15/user/en/tutorial/install-and-setup-bench
- https://docs.frappe.io/framework/user/en/api/rest
- https://docs.frappe.io/framework/v15/user/en/guides/integration/rest_api/token_based_authentication
- https://docs.frappe.io/framework/user/en/guides/integration/webhooks
- https://docs.frappe.io/framework/v15/user/en/desk/printing
- https://github.com/frappe/frappe_docker
- https://github.com/frappe/erpnext
- https://github.com/resilient-tech/india-compliance
- https://docs.indiacompliance.app/docs/configuration/gst_setup
- https://frappe.io/cloud/pricing
- https://docs.frappe.io/cloud/benches
- https://frappe.io/blog/product-updates/product-updates-for-february-2026
