"""
IRN (Invoice Reference Number) handler for rapidcircuitry_core.

Wraps india_compliance's IRN generation to add:
  - Guard: only fire when e-invoicing is enabled and invoice is B2B
  - Retry-friendly: sets rc_irn_status = FAILED on error so the scheduler
    or user can retry without re-submitting the invoice
  - Webhook dispatch after successful IRN generation

Registered in hooks.py:
    doc_events["Sales Invoice"]["on_submit"] = "...irn_handler.on_sales_invoice_submit"
    doc_events["Sales Invoice"]["on_cancel"] = "...irn_handler.on_sales_invoice_cancel"

Custom fields on Sales Invoice (added via fixtures/custom_field.json):
    rc_irn          Data  -- the IRN string returned by IRP
    rc_irn_status   Select (PENDING | GENERATED | FAILED | CANCELLED)
"""

from __future__ import annotations

import logging
from typing import Any

import frappe

logger = logging.getLogger(__name__)

_IRN_FIELD = "rc_irn"
_IRN_STATUS_FIELD = "rc_irn_status"


def on_sales_invoice_submit(doc: Any, method: str | None = None) -> None:
    """Called on Sales Invoice on_submit. Generates IRN if applicable."""
    if not _should_generate_irn(doc):
        return

    try:
        _generate_irn(doc)
    except Exception as exc:
        logger.error(
            "rapidcircuitry_core.irn_handler: IRN generation failed for %s: %s",
            doc.name,
            exc,
        )
        frappe.db.set_value("Sales Invoice", doc.name, _IRN_STATUS_FIELD, "FAILED")
        frappe.msgprint(
            f"IRN generation failed for {doc.name}. "
            "The invoice is submitted but IRN is pending. "
            "Retry from the Sales Invoice form or the scheduler will retry hourly.",
            title="IRN Pending",
            indicator="orange",
        )


def on_sales_invoice_cancel(doc: Any, method: str | None = None) -> None:
    """Remind operator to cancel IRN on the IRP portal within 24 hours."""
    irn = frappe.db.get_value("Sales Invoice", doc.name, _IRN_FIELD)
    if irn:
        frappe.msgprint(
            f"Invoice {doc.name} has IRN {irn}. "
            "Please cancel the IRN on the IRP portal (NIC/ClearTax) within 24 hours.",
            title="Action Required: Cancel IRN on IRP",
            indicator="red",
        )
        frappe.db.set_value(
            "Sales Invoice", doc.name, _IRN_STATUS_FIELD, "CANCELLED"
        )


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _should_generate_irn(doc: Any) -> bool:
    """Return True if this invoice requires IRN generation."""
    existing_irn = frappe.db.get_value("Sales Invoice", doc.name, _IRN_FIELD)
    if existing_irn:
        return False  # already generated

    try:
        gst_settings = frappe.get_single("GST Settings")
        if not getattr(gst_settings, "enable_e_invoice", False):
            return False
    except Exception:
        return False

    # Only B2B invoices (customer has GSTIN) require IRN
    customer_gstin = frappe.db.get_value("Customer", doc.customer, "gstin")
    return bool(customer_gstin)


def _generate_irn(doc: Any) -> None:
    """Delegate IRN generation to india_compliance and persist the result."""
    try:
        from india_compliance.gst_india.utils.e_invoice import (  # type: ignore[import]
            generate_irn,
        )
    except ImportError:
        frappe.throw(
            "india_compliance is not installed. "
            "Install it before enabling e-invoicing.",
            title="Missing Dependency",
        )
        return  # unreachable; satisfies type checker

    irn_response = generate_irn(doc)
    irn = irn_response.get("Irn") or irn_response.get("irn", "")

    frappe.db.set_value(
        "Sales Invoice",
        doc.name,
        {_IRN_FIELD: irn, _IRN_STATUS_FIELD: "GENERATED"},
    )
    logger.info(
        "rapidcircuitry_core.irn_handler: IRN %s generated for %s", irn, doc.name
    )

    from rapidcircuitry_core.api.webhooks import dispatch_webhook

    dispatch_webhook(doc, method="irn_generated")
