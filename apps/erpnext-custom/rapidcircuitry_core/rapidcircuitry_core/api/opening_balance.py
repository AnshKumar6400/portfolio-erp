"""
Opening balance import API.

Whitelisted endpoint (requires "Accounts Manager" role):
    POST /api/method/rapidcircuitry_core.api.opening_balance.upsert_opening_balance
    Body: {
        "fiscal_year": "2026-27",
        "entries": [
            {
                "account": "Debtors - RC",
                "debit": 50000,
                "credit": 0,
                "party_type": "Customer",
                "party": "ACME Ltd"
            },
            ...
        ]
    }

Idempotent: if a Draft Opening Entry already exists for the fiscal year,
it is deleted and replaced. Submitted entries are left untouched.
"""

from __future__ import annotations

from typing import Any

import frappe
from frappe import _
from frappe.utils import today


@frappe.whitelist()
def upsert_opening_balance(
    fiscal_year: str, entries: list[dict[str, Any]]
) -> dict[str, Any]:
    """
    Create or replace a Draft Opening Entry Journal Entry for the fiscal year.

    Returns:
        {"journal_entry": "<JE name>", "status": "created" | "replaced"}
    """
    frappe.only_for("Accounts Manager")

    if not entries:
        frappe.throw(_("No entries provided."), title=_("Invalid Input"))

    _validate_entries(entries)

    existing_name = _find_existing_draft(fiscal_year)
    status = "created"
    if existing_name:
        _delete_draft(existing_name)
        status = "replaced"

    je = _build_journal_entry(fiscal_year, entries)
    je.insert(ignore_permissions=True)

    return {"journal_entry": je.name, "status": status}


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _validate_entries(entries: list[dict[str, Any]]) -> None:
    for i, entry in enumerate(entries):
        if not entry.get("account"):
            frappe.throw(
                _("Entry {0} is missing required field 'account'.").format(i + 1),
                title=_("Validation Error"),
            )
        if float(entry.get("debit", 0)) < 0 or float(entry.get("credit", 0)) < 0:
            frappe.throw(
                _("Entry {0}: debit and credit must be non-negative.").format(i + 1),
                title=_("Validation Error"),
            )


def _find_existing_draft(fiscal_year: str) -> str | None:
    return frappe.db.get_value(
        "Journal Entry",
        {"voucher_type": "Opening Entry", "fiscal_year": fiscal_year, "docstatus": 0},
        "name",
    )


def _delete_draft(name: str) -> None:
    je = frappe.get_doc("Journal Entry", name)
    if je.docstatus == 1:
        frappe.throw(
            _(
                "Opening Entry {0} is already submitted. "
                "Cancel it manually before re-importing."
            ).format(name)
        )
    je.delete(ignore_permissions=True)


def _build_journal_entry(
    fiscal_year: str, entries: list[dict[str, Any]]
) -> Any:
    accounts_rows = []
    for entry in entries:
        row: dict[str, Any] = {
            "account": entry["account"],
            "debit_in_account_currency": float(entry.get("debit", 0)),
            "credit_in_account_currency": float(entry.get("credit", 0)),
        }
        for opt_field in ("party_type", "party", "cost_center"):
            if entry.get(opt_field):
                row[opt_field] = entry[opt_field]
        if entry.get("remarks"):
            row["user_remark"] = entry["remarks"]
        accounts_rows.append(row)

    return frappe.get_doc(
        {
            "doctype": "Journal Entry",
            "voucher_type": "Opening Entry",
            "fiscal_year": fiscal_year,
            "posting_date": today(),
            "company": "Caropet Technologies Private Limited",
            "remark": f"Opening balances imported for FY {fiscal_year}",
            "accounts": accounts_rows,
        }
    )
