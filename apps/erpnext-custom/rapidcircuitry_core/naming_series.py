"""
Naming series definitions for rapidcircuitry_core.

These series mirror the documentSeries entries in /config/company.json.
They are applied via Property Setter upserts at install time (see install.py).

Frappe naming series format: PREFIX/YYYY-YY/.####
The leading dot before # tells Frappe this segment is the auto-increment counter.
Sequences reset on 1 Apr each financial year (enforced by the FY suffix).
"""

from __future__ import annotations

from typing import NamedTuple


class NamingSeries(NamedTuple):
    doctype: str
    field: str
    series: str
    description: str


NAMING_SERIES: tuple[NamingSeries, ...] = (
    NamingSeries(
        doctype="Sales Invoice",
        field="naming_series",
        series="RC/2026-27/.####",
        description="Tax Invoice (Rapid Circuitry)",
    ),
    NamingSeries(
        doctype="Sales Invoice",
        field="naming_series",
        series="EX/2026-27/.####",
        description="Export Invoice",
    ),
    NamingSeries(
        doctype="Sales Invoice",
        field="naming_series",
        series="CN/2026-27/.####",
        description="Credit Note",
    ),
    NamingSeries(
        doctype="Sales Invoice",
        field="naming_series",
        series="DN/2026-27/.####",
        description="Debit Note",
    ),
    NamingSeries(
        doctype="Quotation",
        field="naming_series",
        series="QT/2026-27/.####",
        description="Quotation",
    ),
    NamingSeries(
        doctype="Purchase Order",
        field="naming_series",
        series="PO/2026-27/.####",
        description="Purchase Order",
    ),
    NamingSeries(
        doctype="Delivery Note",
        field="naming_series",
        series="DC/2026-27/.####",
        description="Delivery Challan",
    ),
    NamingSeries(
        doctype="Payment Entry",
        field="naming_series",
        series="RCT/2026-27/.####",
        description="Payment Receipt",
    ),
    # Proforma invoices map to Sales Orders with a distinct series.
    NamingSeries(
        doctype="Sales Order",
        field="naming_series",
        series="PI/2026-27/.####",
        description="Proforma Invoice",
    ),
)


def get_series_for_doctype(doctype: str) -> list[str]:
    """Return all naming series strings registered for a given DocType."""
    return [ns.series for ns in NAMING_SERIES if ns.doctype == doctype]


def apply_naming_series() -> None:
    """
    Upsert Property Setter records to register naming series options in Frappe.

    Called from install.after_install(). Can also be run standalone:
        bench execute rapidcircuitry_core.naming_series.apply_naming_series
    """
    import frappe  # deferred; requires Frappe context

    seen: dict[str, list[str]] = {}
    for ns in NAMING_SERIES:
        seen.setdefault(ns.doctype, []).append(ns.series)

    for doctype, series_list in seen.items():
        options_value = "\n".join(series_list)
        ps_name = f"{doctype}-naming_series-options"

        if frappe.db.exists("Property Setter", ps_name):
            ps = frappe.get_doc("Property Setter", ps_name)
            existing = set(ps.value.splitlines())
            new_entries = set(options_value.splitlines())
            merged = sorted(existing | new_entries)
            ps.value = "\n".join(merged)
            ps.save(ignore_permissions=True)
        else:
            frappe.get_doc(
                {
                    "doctype": "Property Setter",
                    "name": ps_name,
                    "doc_type": doctype,
                    "field_name": "naming_series",
                    "property": "options",
                    "value": options_value,
                    "property_type": "Text",
                    "module": "Rapid Circuitry Core",
                }
            ).insert(ignore_permissions=True)

    frappe.db.commit()
