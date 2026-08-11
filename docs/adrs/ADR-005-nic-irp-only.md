# ADR-005 — NIC IRP Only for E-Invoice (No ClearTax Backup)

| Field | Value |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-05-09 |
| **Deciders** | Aditya Chilka (CEO) — explicit directive |
| **Links** | [development-plan.md §4 Compliance](../development-plan.md) · [SPRINT_03](../sprints/SPRINT_03.md) · [compliance-calendar runbook](../runbooks/compliance-calendar.md) · [incident-response runbook](../runbooks/incident-response.md) · [secret-rotation runbook](../runbooks/secret-rotation.md) |

---

## Context

E-invoicing under GST requires every B2B invoice to be submitted to a government-approved Invoice Registration Portal (IRP) to receive an IRN (Invoice Reference Number) and signed QR code before the invoice can be legally issued. The NIC IRP (`einvoice1.gst.gov.in`) is the government-operated portal — free to use. Several private IRPs (ClearTax `clearirp.in`, Cygnet, IRIS, EY) offer the same API with commercial SLAs and failover routing.

The development plan risk register flags NIC IRP downtime as Medium likelihood / High impact and originally recommended NIC primary + ClearTax backup. However, the CEO has issued an explicit directive: **use NIC IRP only, no ClearTax or other private IRP in v1.**

The `india_compliance` Frappe app (which handles IRN generation) supports multiple IRP configurations; this ADR documents the deliberate choice to configure only NIC and the mitigations that compensate for the absence of a backup IRP.

---

## Decision

Configure **NIC IRP only** (`einvoice1.gst.gov.in`) as the sole IRP. No ClearTax, Cygnet, or other private IRP is integrated. The `irpProvider` field in `config/company.json` remains `"NIC"` and no secondary provider is added.

---

## Rationale

**CEO directive basis:**
- Cost: ClearTax IRP charges ₹0–2,000/mo depending on volume. At Caropet's current invoice volumes (estimated fewer than 50 B2B invoices/month), the benefit is not proportional to cost.
- Complexity: A dual-IRP setup requires failover logic, credential management for two providers, and testing of the switchover path. For a solo build at 2 hrs/day, this integration complexity is not justified.
- Precedent: The majority of Indian SMBs below ₹10 crore AATO operate on NIC IRP alone. NIC IRP's actual uptime record during business hours exceeds 99% based on GST practitioner community reports.

**NIC IRP characteristics:**
- Free — no per-IRN charge, no monthly fee.
- Government-operated — failures are a government outage, not a vendor contractual issue; there is no SLA to negotiate.
- `india_compliance` has native, well-tested NIC IRP support; no custom integration work required.
- NIC IRP provides a sandbox (`einvoice1.gst.gov.in/IRP`) for SPRINT_03 testing before production go-live per [SPRINT_03](../sprints/SPRINT_03.md).

**Downtime mitigation (in lieu of backup IRP):**
1. **IRN retry queue** (Upstash Redis + BullMQ): failed IRN requests are queued with exponential backoff (30 s → 2 min → 10 min → 1 hr). NIC IRP downtime is typically measured in minutes, not hours.
2. **Draft invoice hold**: invoices that fail IRN generation are saved in `DRAFT` state with an `irn_pending` flag. They appear in the accountant dashboard as a pending queue. No PDF is generated and no invoice is sent until IRN is obtained.
3. **30-day IRP rule awareness**: the CGST rule requiring IRN within 30 days of invoice date applies only once AATO ≥ ₹10 cr. A brief NIC outage of hours to 1–2 days does not create a compliance violation at Caropet's current scale.
4. **Monitoring**: `pdf-svc` health check pings NIC IRP and surfaces its status on the CEO dashboard. If NIC is down, the dashboard shows a red "IRP Unavailable" banner immediately.

---

## Consequences

**Positive**
- Zero additional monthly cost for IRP.
- No dual-provider credential management.
- Simpler integration — one IRP API, one set of credentials to rotate per [secret-rotation runbook](../runbooks/secret-rotation.md).
- `india_compliance` NIC integration is the reference implementation with the best community support.

**Negative / Risks**
- Single point of failure for IRN generation during NIC outages.
- During NIC downtime, B2B invoices cannot be legally finalized and sent; revenue collection may be delayed.
- No commercial SLA to hold NIC accountable.

**Mitigations**
- Retry queue + draft hold pattern keeps the queue orderly during outages; accountant has clear visibility.
- If Caropet AATO crosses ₹10 crore and the 30-day IRN rule becomes operationally tight, this ADR must be revisited and ClearTax backup added. A calendar reminder is logged in [compliance-calendar runbook](../runbooks/compliance-calendar.md) to review at each FY start.

---

## Revisit Triggers

- Caropet AATO crosses ₹10 crore (30-day IRP rule becomes operationally tight).
- NIC IRP experiences two or more outages exceeding 4 hours in a single calendar month.
- CEO directive changes.

---

## Alternatives Considered

| Option | Why not chosen |
|---|---|
| NIC primary + ClearTax backup | CEO directive against it; ₹0–2k/mo cost; added integration complexity for 1-dev build |
| ClearTax only | Commercial dependency; cost; NIC is the canonical government portal and free |
| Cygnet / IRIS / EY | Same commercial concerns; less native support in `india_compliance` |
