"""
Frappe hooks for rapidcircuitry_core.

Doc events, scheduler jobs, client scripts, fixtures, and asset includes
are all declared here. Frappe reads this file at startup.
"""

from __future__ import annotations

app_name = "rapidcircuitry_core"
app_title = "Rapid Circuitry Core"
app_publisher = "Caropet Technologies Private Limited"
app_description = "PCB-specific DocTypes and print formats for RAPID CIRCUITRY on ERPNext v15"
app_email = "accounts@rapidcircuitry.com"
app_license = "MIT"
app_version = "0.1.0"

# ---------------------------------------------------------------------------
# Required apps -- Frappe will refuse to install if these are missing
# ---------------------------------------------------------------------------
required_apps = ["frappe", "erpnext", "india_compliance"]

# ---------------------------------------------------------------------------
# Installation hooks
# ---------------------------------------------------------------------------
after_install = "rapidcircuitry_core.install.after_install"
after_uninstall = "rapidcircuitry_core.uninstall.after_uninstall"

# ---------------------------------------------------------------------------
# Document event hooks
# ---------------------------------------------------------------------------
doc_events = {
    "Sales Invoice": {
        # Trigger IRN generation via india_compliance IRP on invoice submit.
        # The actual IRP call is delegated to rapidcircuitry_core.api.irn_handler
        # which wraps india_compliance's generate_irn utility so we can add
        # retry logic and webhook dispatch without forking india_compliance.
        "on_submit": "rapidcircuitry_core.api.irn_handler.on_sales_invoice_submit",
        "on_cancel": "rapidcircuitry_core.api.irn_handler.on_sales_invoice_cancel",
    },
    "Project Plus": {
        "validate": "rapidcircuitry_core.rapidcircuitry_core.doctype.project_plus.project_plus.validate",
        "on_update": "rapidcircuitry_core.api.webhooks.dispatch_webhook",
    },
    "BOM Version": {
        "on_submit": "rapidcircuitry_core.rapidcircuitry_core.doctype.bom_version.bom_version.on_submit",
        "on_cancel": "rapidcircuitry_core.rapidcircuitry_core.doctype.bom_version.bom_version.on_cancel",
        "on_update": "rapidcircuitry_core.api.webhooks.dispatch_webhook",
    },
    "Engineering Milestone": {
        "on_update": "rapidcircuitry_core.api.webhooks.dispatch_webhook",
    },
    "Project Expense": {
        "on_update": "rapidcircuitry_core.api.webhooks.dispatch_webhook",
    },
}

# ---------------------------------------------------------------------------
# Scheduler events
# ---------------------------------------------------------------------------
scheduler_events = {
    "daily": [
        # Fetch GSTR-2B from GSTN via india_compliance and store reconciliation data.
        "rapidcircuitry_core.tasks.gstr2b_sync.sync_gstr2b",
        # Rotate any expiring LUT reminders.
        "rapidcircuitry_core.tasks.compliance_reminders.check_lut_expiry",
    ],
    "hourly": [
        # Retry failed webhook dispatches (stored in Webhook Log).
        "rapidcircuitry_core.tasks.webhook_retry.retry_failed_webhooks",
    ],
}

# ---------------------------------------------------------------------------
# Fixtures -- JSON files in the fixtures/ directory that bench migrate imports
# ---------------------------------------------------------------------------
fixtures = [
    # Custom fields added to standard ERPNext DocTypes
    {
        "doctype": "Custom Field",
        "filters": [["module", "=", "Rapid Circuitry Core"]],
    },
    # Property setters for default print formats, naming series overrides
    {
        "doctype": "Property Setter",
        "filters": [["module", "=", "Rapid Circuitry Core"]],
    },
    # Letter head
    {
        "doctype": "Letter Head",
        "filters": [["name", "=", "Rapid Circuitry"]],
    },
]

# ---------------------------------------------------------------------------
# Client-side form scripts bundled with the app
# ---------------------------------------------------------------------------
doctype_js = {
    "Sales Invoice": "public/js/sales_invoice.js",
}

# ---------------------------------------------------------------------------
# App-wide CSS / JS includes (loaded on every Desk page)
# ---------------------------------------------------------------------------
app_include_css = [
    "/assets/rapidcircuitry_core/css/rapidcircuitry.css",
]

app_include_js: list[str] = []  # per-doctype scripts preferred; no global JS needed

# ---------------------------------------------------------------------------
# Jinja template global filters / methods exposed to print formats
# ---------------------------------------------------------------------------
jinja = {
    "methods": [
        "rapidcircuitry_core.utils.amount_in_words",
        "rapidcircuitry_core.utils.format_gstin",
        "rapidcircuitry_core.utils.get_company_defaults",
    ],
}

# ---------------------------------------------------------------------------
# Override standard Frappe / ERPNext whitelisted methods (use sparingly)
# ---------------------------------------------------------------------------
override_whitelisted_methods: dict[str, str] = {}

# ---------------------------------------------------------------------------
# Website / portal hooks (Phase 3 -- customer/vendor portals)
# ---------------------------------------------------------------------------
website_route_rules: list[dict] = []
