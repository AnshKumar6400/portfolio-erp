"""
after_uninstall hook for rapidcircuitry_core.

Cleans up app-owned configuration records.
Custom DocType data (Project Plus, BOM Version, etc.) is NOT deleted
automatically to prevent accidental data loss. Drop those tables manually
if a full teardown is required.
"""

from __future__ import annotations

import logging

import frappe

logger = logging.getLogger(__name__)


def after_uninstall() -> None:
    """Entry point declared in hooks.py -> after_uninstall."""
    _remove_letter_head()
    _remove_property_setters()
    frappe.db.commit()
    logger.info("rapidcircuitry_core: uninstall cleanup complete")


def _remove_letter_head() -> None:
    if frappe.db.exists("Letter Head", "Rapid Circuitry"):
        frappe.delete_doc(
            "Letter Head", "Rapid Circuitry", ignore_permissions=True
        )
        logger.info("rapidcircuitry_core: Letter Head 'Rapid Circuitry' removed")


def _remove_property_setters() -> None:
    """Remove Property Setter records created by this app."""
    ps_list = frappe.get_all(
        "Property Setter",
        filters={"module": "Rapid Circuitry Core"},
        pluck="name",
    )
    for ps_name in ps_list:
        frappe.delete_doc(
            "Property Setter", ps_name, ignore_permissions=True
        )
    if ps_list:
        logger.info(
            "rapidcircuitry_core: removed %d Property Setter records", len(ps_list)
        )
