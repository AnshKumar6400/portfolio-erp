/**
 * sales_invoice.js
 * Client-side form script for Sales Invoice.
 *
 * Loaded via hooks.py -> doctype_js["Sales Invoice"].
 * Runs in the Frappe Desk browser context.
 *
 * Responsibilities:
 *   1. Warn if the customer GSTIN is missing (B2C vs B2B indicator).
 *   2. Auto-trigger place-of-supply refresh when customer changes.
 *   3. Show IRN status indicator in the form dashboard header.
 *   4. Provide a manual "Generate IRN" button for FAILED/PENDING invoices.
 */

frappe.ui.form.on("Sales Invoice", {

  onload: function (frm) {
    _set_irn_indicator(frm);
  },

  refresh: function (frm) {
    _set_irn_indicator(frm);

    if (
      frm.doc.docstatus === 1 &&
      ["FAILED", "PENDING"].includes(frm.doc.rc_irn_status)
    ) {
      frm.add_custom_button(__("Generate IRN"), function () {
        frappe.confirm(
          __("Retry IRN generation for {0}?", [frm.doc.name]),
          function () {
            frappe.call({
              method: "rapidcircuitry_core.rapidcircuitry_core.api.irn_handler.on_sales_invoice_submit",
              args: { doc: frm.doc, method: "on_submit" },
              freeze: true,
              freeze_message: __("Contacting IRP..."),
              callback: function (r) {
                if (!r.exc) {
                  frm.reload_doc();
                  frappe.show_alert(
                    { message: __("IRN generation triggered."), indicator: "green" },
                    5
                  );
                }
              },
            });
          }
        );
      }, __("GST"));
    }
  },

  customer: function (frm) {
    if (!frm.doc.customer) return;

    frappe.db.get_value(
      "Customer",
      frm.doc.customer,
      ["gstin", "customer_primary_address"],
      function (value) {
        if (!value) return;

        if (!value.gstin) {
          frappe.show_alert(
            {
              message: __(
                "Customer {0} has no GSTIN — invoice will be treated as B2C (no IRN required).",
                [frm.doc.customer]
              ),
              indicator: "orange",
            },
            8
          );
        } else {
          // Trigger india_compliance place-of-supply auto-fill
          frm.trigger("customer_address");
        }
      }
    );
  },

  validate: function (frm) {
    if (!frm.doc.customer || frm.doc.grand_total <= 0) return;

    frappe.db.get_value(
      "Customer",
      frm.doc.customer,
      "gstin",
      function (value) {
        if (value && !value.gstin) {
          frappe.show_alert(
            {
              message: __(
                "No GSTIN for {0}. Confirm this is a B2C transaction before submitting.",
                [frm.doc.customer]
              ),
              indicator: "orange",
            },
            6
          );
        }
      }
    );
  },
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function _set_irn_indicator(frm) {
  const status = frm.doc.rc_irn_status;
  if (!status) return;

  const colour_map = {
    GENERATED: "green",
    FAILED: "red",
    PENDING: "orange",
    CANCELLED: "grey",
  };

  const irn_short = frm.doc.rc_irn
    ? frm.doc.rc_irn.substring(0, 20) + "…"
    : "";

  frm.dashboard.set_headline_alert(
    `<span class="indicator ${colour_map[status] || "grey"}">
      IRN ${status}${irn_short ? ": " + irn_short : ""}
    </span>`
  );
}
