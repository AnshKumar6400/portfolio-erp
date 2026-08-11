"""
BOM Version DocType controller.

Submittable: yes. Represents a point-in-time snapshot of either an
Engineering BOM (EBOM) or Manufacturing BOM (MBOM) for a Project Plus.

State machine: DRAFT -> RELEASED (on submit) -> SUPERSEDED (when a newer
revision is released for the same project + kind).
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import now_datetime


class BOMVersion(Document):
    # ------------------------------------------------------------------
    # Lifecycle hooks
    # ------------------------------------------------------------------

    def validate(self) -> None:
        self._validate_revision_unique()
        self._validate_lines_not_empty()

    def on_submit(self) -> None:
        self._mark_status_released()
        self._supersede_previous_versions()

    def on_cancel(self) -> None:
        # Revert to DRAFT so a corrected version can be re-submitted.
        frappe.db.set_value(self.doctype, self.name, "status", "DRAFT")

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _validate_revision_unique(self) -> None:
        """Revision label must be unique per project + kind."""
        existing = frappe.db.exists(
            "BOM Version",
            {
                "project_plus": self.project_plus,
                "kind": self.kind,
                "revision": self.revision,
                "name": ("!=", self.name),
                "docstatus": ("!=", 2),  # exclude cancelled
            },
        )
        if existing:
            frappe.throw(
                _(
                    "Revision {0} already exists for project {1} ({2}). "
                    "Use a different revision label."
                ).format(self.revision, self.project_plus, self.kind),
                title=_("Duplicate Revision"),
            )

    def _validate_lines_not_empty(self) -> None:
        if not self.lines:
            frappe.throw(
                _("BOM Version must contain at least one BOM Line."),
                title=_("Empty BOM"),
            )

    def _mark_status_released(self) -> None:
        frappe.db.set_value(
            self.doctype,
            self.name,
            {
                "status": "RELEASED",
                "released_on": now_datetime(),
                "released_by": frappe.session.user,
            },
        )

    def _supersede_previous_versions(self) -> None:
        """Mark all other RELEASED versions of the same project + kind as SUPERSEDED."""
        frappe.db.sql(
            """
            UPDATE `tabBOM Version`
            SET status = 'SUPERSEDED'
            WHERE project_plus = %(project)s
              AND kind        = %(kind)s
              AND name       != %(name)s
              AND status      = 'RELEASED'
              AND docstatus   = 1
            """,
            {"project": self.project_plus, "kind": self.kind, "name": self.name},
        )
