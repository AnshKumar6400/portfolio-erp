"""
BOM diff API -- compute field-level differences between two BOM Versions.

Whitelisted endpoint:
    POST /api/method/rapidcircuitry_core.api.bom_diff.compute_diff
    Body: {"version_a": "BOM-0001", "version_b": "BOM-0002"}

Returns a JSON-serialisable diff dict for the Next.js diff viewer.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

import frappe
from frappe import _

_COMPARE_FIELDS: tuple[str, ...] = (
    "mpn",
    "manufacturer",
    "qty",
    "unit_cost",
    "lifecycle_status",
)


@dataclass
class LineDiff:
    ref_des: str
    change: str  # "added" | "removed" | "modified" | "unchanged"
    field: str | None = None
    old_value: Any = None
    new_value: Any = None


@frappe.whitelist()
def compute_diff(version_a: str, version_b: str) -> dict[str, Any]:
    """
    Compute a structured diff between two BOM Version documents.

    Args:
        version_a: Name of the base BOM Version (older / left side).
        version_b: Name of the target BOM Version (newer / right side).

    Returns:
        {
          "version_a": "BOM-0001",
          "version_b": "BOM-0002",
          "summary": {"added": N, "removed": N, "modified": N, "unchanged": N},
          "lines": [{"ref_des": ..., "change": ..., "field": ..., ...}]
        }
    """
    doc_a = _load_bom_version(version_a)
    doc_b = _load_bom_version(version_b)

    lines_a: dict[str, dict] = {row.ref_des: row.as_dict() for row in doc_a.lines}
    lines_b: dict[str, dict] = {row.ref_des: row.as_dict() for row in doc_b.lines}

    diffs: list[LineDiff] = []
    for ref in sorted(set(lines_a) | set(lines_b)):
        if ref not in lines_a:
            diffs.append(LineDiff(ref_des=ref, change="added"))
        elif ref not in lines_b:
            diffs.append(LineDiff(ref_des=ref, change="removed"))
        else:
            row_a, row_b = lines_a[ref], lines_b[ref]
            changed = False
            for field in _COMPARE_FIELDS:
                val_a = row_a.get(field)
                val_b = row_b.get(field)
                if val_a != val_b:
                    diffs.append(
                        LineDiff(
                            ref_des=ref,
                            change="modified",
                            field=field,
                            old_value=val_a,
                            new_value=val_b,
                        )
                    )
                    changed = True
            if not changed:
                diffs.append(LineDiff(ref_des=ref, change="unchanged"))

    summary = {
        "added": sum(1 for d in diffs if d.change == "added"),
        "removed": sum(1 for d in diffs if d.change == "removed"),
        "modified": sum(1 for d in diffs if d.change == "modified"),
        "unchanged": sum(1 for d in diffs if d.change == "unchanged"),
    }

    return {
        "version_a": version_a,
        "version_b": version_b,
        "summary": summary,
        "lines": [asdict(d) for d in diffs],
    }


def _load_bom_version(name: str) -> Any:
    if not frappe.db.exists("BOM Version", name):
        frappe.throw(
            _("BOM Version {0} not found.").format(name),
            frappe.DoesNotExistError,
        )
    return frappe.get_doc("BOM Version", name)
