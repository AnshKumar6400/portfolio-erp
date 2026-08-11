"""
Unit tests for BOM diff API (bom_diff.compute_diff).

Runs without a live Frappe bench -- uses unittest.mock to stub frappe.
"""

from __future__ import annotations

import sys
import types
import unittest
from unittest.mock import MagicMock, patch


# ---------------------------------------------------------------------------
# Minimal frappe stub
# ---------------------------------------------------------------------------

def _install_frappe_stub() -> None:
    frappe = types.ModuleType("frappe")
    frappe.whitelist = lambda fn: fn

    class DoesNotExistError(Exception):
        pass

    frappe.DoesNotExistError = DoesNotExistError
    frappe.db = MagicMock()
    frappe.throw = MagicMock(side_effect=RuntimeError("frappe.throw called"))
    sys.modules["frappe"] = frappe


if "frappe" not in sys.modules:
    _install_frappe_stub()

from rapidcircuitry_core.rapidcircuitry_core.api.bom_diff import compute_diff  # noqa: E402


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _bom_line(ref_des: str, **kwargs: object) -> MagicMock:
    row = MagicMock()
    row.ref_des = ref_des
    row.as_dict.return_value = {
        "ref_des": ref_des,
        "mpn": kwargs.get("mpn", "PART-001"),
        "manufacturer": kwargs.get("manufacturer", "ACME"),
        "qty": kwargs.get("qty", 1.0),
        "unit_cost": kwargs.get("unit_cost", 100.0),
        "lifecycle_status": kwargs.get("lifecycle_status", "ACTIVE"),
    }
    return row


def _bom_doc(lines: list) -> MagicMock:
    doc = MagicMock()
    doc.lines = lines
    return doc


class TestBomDiff(unittest.TestCase):

    def _run(self, lines_a: list, lines_b: list) -> dict:
        import frappe as fr
        fr.db.exists.return_value = True
        with patch(
            "rapidcircuitry_core.rapidcircuitry_core.api.bom_diff.frappe.get_doc",
            side_effect=[_bom_doc(lines_a), _bom_doc(lines_b)],
        ):
            return compute_diff("BOM-A", "BOM-B")

    def test_identical_boms_all_unchanged(self) -> None:
        line = _bom_line("U1")
        result = self._run([line], [line])
        self.assertEqual(result["summary"]["unchanged"], 1)
        self.assertEqual(result["summary"]["modified"] + result["summary"]["added"] + result["summary"]["removed"], 0)

    def test_added_line_detected(self) -> None:
        result = self._run(
            [_bom_line("U1")],
            [_bom_line("U1"), _bom_line("R1", mpn="100R")],
        )
        self.assertEqual(result["summary"]["added"], 1)

    def test_removed_line_detected(self) -> None:
        result = self._run(
            [_bom_line("U1"), _bom_line("C1", mpn="100nF")],
            [_bom_line("U1")],
        )
        self.assertEqual(result["summary"]["removed"], 1)

    def test_mpn_change_detected(self) -> None:
        result = self._run(
            [_bom_line("U1", mpn="OLD")],
            [_bom_line("U1", mpn="NEW")],
        )
        mods = [d for d in result["lines"] if d["change"] == "modified"]
        self.assertEqual(len(mods), 1)
        self.assertEqual(mods[0]["field"], "mpn")
        self.assertEqual(mods[0]["old_value"], "OLD")
        self.assertEqual(mods[0]["new_value"], "NEW")

    def test_summary_has_all_keys(self) -> None:
        result = self._run([], [])
        for key in ("added", "removed", "modified", "unchanged"):
            self.assertIn(key, result["summary"])

    def test_version_names_in_response(self) -> None:
        result = self._run([], [])
        self.assertEqual(result["version_a"], "BOM-A")
        self.assertEqual(result["version_b"], "BOM-B")
