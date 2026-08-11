"""
Project Plus DocType controller.

New DocType (not an extension of ERPNext's native Project) to avoid
upgrade conflicts. Tracks PCB-specific project metadata: type, billing mode,
milestones, and links to BOM versions, time entries, and expenses.
"""

from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document


class ProjectPlus(Document):
    # ------------------------------------------------------------------
    # Lifecycle hooks
    # ------------------------------------------------------------------

    def validate(self) -> None:
        self._validate_dates()
        self._validate_billing_fields()
        self._set_project_code()

    def before_submit(self) -> None:
        if self.status not in ("ACTIVE", "COMPLETED"):
            frappe.throw(
                _("Project must be ACTIVE or COMPLETED before submitting."),
                title=_("Invalid Status"),
            )

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _validate_dates(self) -> None:
        if self.start_date and self.expected_end_date:
            if self.expected_end_date < self.start_date:
                frappe.throw(
                    _("Expected End Date cannot be before Start Date."),
                    title=_("Invalid Dates"),
                )

    def _validate_billing_fields(self) -> None:
        if self.billing_mode in ("FIXED_FEE", "MILESTONE"):
            if not self.fixed_fee_amount or self.fixed_fee_amount <= 0:
                frappe.throw(
                    _(
                        "Fixed Fee Amount is required for {0} billing mode."
                    ).format(self.billing_mode),
                    title=_("Missing Field"),
                )
        if self.billing_mode == "TIME_AND_MATERIALS":
            if not self.hourly_rate or self.hourly_rate <= 0:
                frappe.throw(
                    _(
                        "Hourly Rate is required for TIME_AND_MATERIALS billing mode."
                    ),
                    title=_("Missing Field"),
                )

    def _set_project_code(self) -> None:
        """Populate project_code from the autoname series after first save."""
        if self.name and not self.project_code:
            self.project_code = self.name
