"""
after_install hook for rapidcircuitry_core.

Runs once when `bench install-app rapidcircuitry_core` completes.
Order of operations:
  1. Apply naming series (Property Setter upsert)
  2. Create / update the Rapid Circuitry Letter Head
  3. Set company-level defaults (currency, letter head link, contact)
  4. Warn if india_compliance IRP credentials are unconfigured
"""

from __future__ import annotations

import logging

import frappe

logger = logging.getLogger(__name__)


def after_install() -> None:
    """Entry point declared in hooks.py -> after_install."""
    _apply_naming_series()
    _create_letter_head()
    _set_company_defaults()
    _check_india_compliance()
    frappe.db.commit()
    frappe.msgprint(
        "rapidcircuitry_core installed successfully. "
        "Please configure IRP credentials under GST Settings.",
        title="Rapid Circuitry Core",
        indicator="green",
    )


# ---------------------------------------------------------------------------
# Naming series
# ---------------------------------------------------------------------------

def _apply_naming_series() -> None:
    from rapidcircuitry_core.naming_series import apply_naming_series

    try:
        apply_naming_series()
        logger.info("rapidcircuitry_core: naming series applied")
    except Exception:
        logger.exception("rapidcircuitry_core: failed to apply naming series")


# ---------------------------------------------------------------------------
# Letter Head
# ---------------------------------------------------------------------------

def _create_letter_head() -> None:
    """Upsert the Rapid Circuitry branded Letter Head."""
    name = "Rapid Circuitry"
    if frappe.db.exists("Letter Head", name):
        logger.info(
            "rapidcircuitry_core: Letter Head '%s' already exists, skipping", name
        )
        return

    lh = frappe.get_doc(
        {
            "doctype": "Letter Head",
            "name": name,
            "letter_head_name": name,
            "is_default": 1,
            "content": _letter_head_html(),
            "footer": _letter_head_footer_html(),
        }
    )
    lh.insert(ignore_permissions=True)
    logger.info("rapidcircuitry_core: Letter Head '%s' created", name)


def _letter_head_html() -> str:
    return (
        '<div style="font-family:Inter,system-ui,sans-serif;'
        "padding:0 0 8px 0;border-bottom:2px solid #10B981;\">"
        "<table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\"><tr>"
        "<td style=\"vertical-align:middle;\">"
        "<div style=\"color:#10B981;font-size:22px;font-weight:700;"
        "letter-spacing:2px;text-transform:uppercase;\">RAPID CIRCUITRY</div>"
        "<div style=\"color:#1A1A1A;font-size:11px;margin-top:2px;\">"
        "Caropet Technologies Private Limited</div>"
        "<div style=\"color:#555;font-size:10px;margin-top:4px;line-height:1.5;\">"
        "6-3-628/7/1, Anand Nagar Colony, Hyderabad, Telangana 500004<br>"
        "GSTIN: 36AAJCC4328F1ZR &nbsp;|&nbsp; CIN: U74999TG2021PTC150690<br>"
        "Ph: +91-6301406645 &nbsp;|&nbsp; accounts@rapidcircuitry.com"
        " &nbsp;|&nbsp; www.rapidcircuitry.com"
        "</div></td></tr></table></div>"
    )


def _letter_head_footer_html() -> str:
    return (
        '<div style="font-family:Inter,system-ui,sans-serif;font-size:9px;'
        "color:#888;border-top:1px solid #ddd;padding:6px 0 0 0;"
        "text-align:center;\">"
        "This is a computer-generated document and does not require a physical signature."
        " &nbsp;|&nbsp; RAPID CIRCUITRY &mdash; Caropet Technologies Private Limited"
        "</div>"
    )


# ---------------------------------------------------------------------------
# Company defaults
# ---------------------------------------------------------------------------

def _set_company_defaults() -> None:
    """Set ERPNext company-level defaults from company.json values."""
    company_name = "Caropet Technologies Private Limited"
    if not frappe.db.exists("Company", company_name):
        logger.warning(
            "rapidcircuitry_core: Company '%s' not found; skipping defaults. "
            "Create the company in ERPNext first.",
            company_name,
        )
        return

    company = frappe.get_doc("Company", company_name)
    company.default_currency = "INR"
    company.country = "India"
    company.tax_id = "36AAJCC4328F1ZR"
    company.phone_no = "+91-6301406645"
    company.email = "accounts@rapidcircuitry.com"
    company.website = "https://www.rapidcircuitry.com"
    company.default_letter_head = "Rapid Circuitry"
    company.save(ignore_permissions=True)
    logger.info(
        "rapidcircuitry_core: company defaults set for '%s'", company_name
    )


# ---------------------------------------------------------------------------
# india_compliance check
# ---------------------------------------------------------------------------

def _check_india_compliance() -> None:
    """Warn if india_compliance GST Settings have no IRP credentials."""
    try:
        gst_settings = frappe.get_single("GST Settings")
        if not getattr(gst_settings, "gstin", None):
            frappe.msgprint(
                "india_compliance GST Settings appear unconfigured. "
                "Please set GSTIN and IRP credentials before generating IRNs.",
                title="Action Required",
                indicator="orange",
            )
    except Exception:
        logger.warning(
            "rapidcircuitry_core: could not read GST Settings -- "
            "ensure india_compliance is installed"
        )
