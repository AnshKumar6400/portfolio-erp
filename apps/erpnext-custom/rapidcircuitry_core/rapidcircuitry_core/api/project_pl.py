"""
Project P&L computation API.

Whitelisted endpoint:
    POST /api/method/rapidcircuitry_core.api.project_pl.get_project_pl
    Body: {"project_plus": "PRJ-ACME-0001"}

Computes:
    billed_revenue = SUM(Sales Invoice.grand_total) where project=this, submitted
    bom_cost       = SUM(qty * unit_cost) from latest RELEASED BOM Version lines
    labour_cost    = SUM(hours) * hourly_rate from billable Time Entry Plus rows
    expense_total  = SUM(amount) from APPROVED/REIMBURSED Project Expense rows
    gross_profit   = billed_revenue - bom_cost - labour_cost - expense_total
    margin_pct     = gross_profit / billed_revenue * 100  (0 if no revenue)
"""

from __future__ import annotations

from typing import Any

import frappe
from frappe import _


@frappe.whitelist()
def get_project_pl(project_plus: str) -> dict[str, Any]:
    """Return a P&L summary dict for the given Project Plus name."""
    if not frappe.db.exists("Project Plus", project_plus):
        frappe.throw(
            _("Project Plus {0} not found.").format(project_plus),
            frappe.DoesNotExistError,
        )

    project = frappe.get_doc("Project Plus", project_plus)

    billed_revenue = _get_billed_revenue(project_plus)
    bom_cost = _get_bom_cost(project_plus)
    labour_cost = _get_labour_cost(project_plus, float(project.hourly_rate or 0))
    expense_total = _get_expense_total(project_plus)

    gross_profit = billed_revenue - bom_cost - labour_cost - expense_total
    margin_pct = (gross_profit / billed_revenue * 100) if billed_revenue else 0.0

    return {
        "project_plus": project_plus,
        "currency": project.currency or "INR",
        "billed_revenue": round(billed_revenue, 2),
        "bom_cost": round(bom_cost, 2),
        "labour_cost": round(labour_cost, 2),
        "expense_total": round(expense_total, 2),
        "gross_profit": round(gross_profit, 2),
        "margin_pct": round(margin_pct, 2),
        "target_margin_pct": project.target_margin_pct or 0,
    }


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _get_billed_revenue(project_plus: str) -> float:
    result = frappe.db.sql(
        """
        SELECT COALESCE(SUM(grand_total), 0)
        FROM `tabSales Invoice`
        WHERE project = %(project)s
          AND docstatus = 1
        """,
        {"project": project_plus},
    )
    return float(result[0][0]) if result else 0.0


def _get_bom_cost(project_plus: str) -> float:
    """Use the most-recently modified RELEASED BOM Version for cost roll-up."""
    bom_name = frappe.db.get_value(
        "BOM Version",
        {"project_plus": project_plus, "status": "RELEASED", "docstatus": 1},
        "name",
        order_by="modified desc",
    )
    if not bom_name:
        return 0.0
    result = frappe.db.sql(
        """
        SELECT COALESCE(SUM(qty * unit_cost), 0)
        FROM `tabBOM Line`
        WHERE parent = %(bom)s
        """,
        {"bom": bom_name},
    )
    return float(result[0][0]) if result else 0.0


def _get_labour_cost(project_plus: str, hourly_rate: float) -> float:
    if not hourly_rate:
        return 0.0
    result = frappe.db.sql(
        """
        SELECT COALESCE(SUM(hours), 0)
        FROM `tabTime Entry Plus`
        WHERE project_plus = %(project)s
          AND billable = 1
        """,
        {"project": project_plus},
    )
    total_hours = float(result[0][0]) if result else 0.0
    return total_hours * hourly_rate


def _get_expense_total(project_plus: str) -> float:
    result = frappe.db.sql(
        """
        SELECT COALESCE(SUM(amount), 0)
        FROM `tabProject Expense`
        WHERE project_plus = %(project)s
          AND status IN ('APPROVED', 'REIMBURSED')
        """,
        {"project": project_plus},
    )
    return float(result[0][0]) if result else 0.0
