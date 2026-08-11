"""
Unit tests for Project Plus DocType controller.

Run with:
    bench --site yoursite.localhost run-tests --app rapidcircuitry_core \
          --module rapidcircuitry_core.tests.test_project_plus
"""

from __future__ import annotations

import unittest

import frappe
from frappe.utils import add_days, today


class TestProjectPlus(unittest.TestCase):

    @classmethod
    def setUpClass(cls) -> None:
        if not frappe.db.exists("Customer", "RC-Test-Customer"):
            frappe.get_doc(
                {
                    "doctype": "Customer",
                    "customer_name": "RC-Test-Customer",
                    "customer_type": "Company",
                    "customer_group": frappe.db.get_value(
                        "Customer Group", {"is_group": 0}, "name"
                    ),
                    "territory": frappe.db.get_value(
                        "Territory", {"is_group": 0}, "name"
                    ),
                }
            ).insert(ignore_permissions=True)
            frappe.db.commit()

    def _make_project(self, **kwargs: object) -> object:
        defaults: dict = {
            "doctype": "Project Plus",
            "customer": "RC-Test-Customer",
            "project_type": "DESIGN",
            "billing_mode": "FIXED_FEE",
            "fixed_fee_amount": 50000,
            "status": "DRAFT",
        }
        defaults.update(kwargs)
        return frappe.get_doc(defaults)

    # ------------------------------------------------------------------

    def test_valid_fixed_fee_project_saves(self) -> None:
        proj = self._make_project()
        proj.insert(ignore_permissions=True)
        self.assertIsNotNone(proj.name)
        proj.delete(ignore_permissions=True)

    def test_project_code_equals_name_after_insert(self) -> None:
        proj = self._make_project()
        proj.insert(ignore_permissions=True)
        self.assertEqual(proj.project_code, proj.name)
        proj.delete(ignore_permissions=True)

    def test_end_date_before_start_date_raises(self) -> None:
        proj = self._make_project(
            start_date=today(),
            expected_end_date=add_days(today(), -1),
        )
        with self.assertRaises(frappe.ValidationError):
            proj.insert(ignore_permissions=True)

    def test_fixed_fee_zero_raises(self) -> None:
        proj = self._make_project(billing_mode="FIXED_FEE", fixed_fee_amount=0)
        with self.assertRaises(frappe.ValidationError):
            proj.insert(ignore_permissions=True)

    def test_tm_missing_hourly_rate_raises(self) -> None:
        proj = self._make_project(
            billing_mode="TIME_AND_MATERIALS", fixed_fee_amount=None, hourly_rate=0
        )
        with self.assertRaises(frappe.ValidationError):
            proj.insert(ignore_permissions=True)

    def test_time_and_materials_with_rate_saves(self) -> None:
        proj = self._make_project(
            billing_mode="TIME_AND_MATERIALS", fixed_fee_amount=None, hourly_rate=2500
        )
        proj.insert(ignore_permissions=True)
        self.assertEqual(proj.billing_mode, "TIME_AND_MATERIALS")
        proj.delete(ignore_permissions=True)
