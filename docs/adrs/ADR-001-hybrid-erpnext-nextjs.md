# ADR-001 — Hybrid Foundation: ERPNext Backend + Next.js UI

| Field | Value |
|---|---| 
| **Status** | Accepted |
| **Date** | 2026-05-09 | 
| **Deciders** | Aditya Chilka (CEO) |
| **Links** | [development-plan.md §3](../development-plan.md) · [SPRINT_00](../sprints/SPRINT_00.md) · [ADR-012](ADR-012-frappe-cloud-managed.md) |

--- 

## Context

Caropet Technologies (trading as RAPID CIRCUITRY) needs an internal accounting + project tracking system to replace spreadsheets. The business does PCB design, EMS, and IoT consulting — three revenue models with different compliance needs (milestone billing, dispatch-linked revenue, TDS, GST 18%, e-invoicing). The system must be productizable for other electronics SMBs without a full rewrite.

Three architectural options were evaluated:

1. **Pure ERPNext** — accept Frappe's UI as-is, possibly skin it.
2. **Pure Next.js** — build double-entry, GST, IRP, BOM from scratch.
3. **Hybrid** — ERPNext as the headless accounting + compliance engine; Next.js as the modern UI + custom feature layer.

The key question: where is Caropet's engineering moat, and what is commodity?

---

## Decision

Use **ERPNext v15 on Frappe Cloud (managed)** as the accounting and compliance backend, accessed exclusively via REST API and webhooks, with **Next.js 15 (App Router, RSC)** as the full UI layer. No Frappe Desk UI is exposed to any end user.

---

## Rationale

**Why not pure ERPNext?**

- Frappe Desk UI is non-responsive, requires JQuery-era mental models, and cannot be made to feel like a modern SaaS without effort equal to writing a new UI.
- Productization path means multi-tenanting or white-labeling — both hostile to ERPNext's app model. Frappe's `site` abstraction is a filesystem concept, not a DB-partition concept.
- Custom portals (customer, vendor, CA read-only) require building outside Frappe regardless; once that work exists, the remaining Frappe UI has zero users.
- CEO PWA push notifications, BOM versioning with diff views, and PCB-specific project fields are materially easier in Next.js than in custom Frappe DocTypes + client scripts.

**Why not pure Next.js?**

- Indian GST compliance is genuinely hard. The `india_compliance` Frappe app covers GSTR-1/3B/9 JSON generation, IRN signing via NIC IRP, GSTR-2B periodic fetch, e-way bill, TDS multi-section deduction, and HSN/SAC validation. A team maintained this for years; reinventing it is 6–9 person-months of undifferentiated compliance work with high correctness risk.
- Double-entry correctness (debit = credit enforced at DB level, period locking, reconciliation state machine) is solved inside Frappe. Rewriting an accounting engine is a separate project.
- BOM costing, stock valuation (FIFO/MA), and work order tracking are ERPNext modules we get free.

**Why hybrid?** 

- We spend engineering time on what differentiates the product: CEO cash transparency, PCB-aware project tracking, polished portals, UX quality.
- ERPNext REST API (`/api/resource/<DocType>`) plus Frappe webhooks provides a clean contract boundary. The frontend never imports Frappe internals.
- Progressive migration is possible: if ERPNext becomes a bottleneck in Phase 4+, individual modules can be replaced behind the same API contract without touching the UI.
- Frappe Cloud removes all ops overhead — critical for a solo build at 2 hrs/day.

---

## Consequences

**Positive**
- India GST compliance (GSTR JSONs, IRN, 2B reco, TDS) is immediately production-ready.
- Double-entry ledger is Frappe-managed; no accounting bugs from our code.
- Zero infrastructure ops on the accounting layer.
- Productization path is clear: swap ERPNext for own engine behind stable API contract.

**Negative / Risks**
- Two deploy targets (Vercel + Frappe Cloud) mean two incident surfaces; mitigated by [incident-response runbook](../runbooks/incident-response.md).
- REST API latency adds ~50–150 ms per Frappe call; mitigated with server-layer read cache (TanStack Query on RSC hydration).
- ERPNext major upgrades (v15 → v16) must be coordinated with custom app compatibility — see [ADR-012](ADR-012-frappe-cloud-managed.md) for the managed upgrade process.
- Frappe Cloud pricing scales with compute; budgeted ₹4,000/mo, revisit if heavy reporting queries spike.

**Mitigations**
- Custom DocTypes (Project, BOM Version, Engineering Milestone) live in our own Frappe app repo — not in ERPNext core — so upgrades do not break our schema.
- All Frappe API calls route through a typed adapter (`packages/frappe-client`); UI components never call Frappe directly.

---

## Alternatives Considered

| Option | Why rejected |
|---|---|
| Pure ERPNext (Frappe UI) | Unacceptable UX; productization hostile; portal build cost comparable to Next.js anyway |
| Pure Next.js + custom accounting | 6–9 PM undifferentiated compliance work; high correctness risk on double-entry |
| Odoo Community | Worse India GST compliance; similar lock-in; Python-only extension model |
| Zoho Books + custom UI | SaaS data lock-in; no self-host path; productization impossible |
| Tally + API bridge | Desktop-first; no real-time REST API; async-only integration patterns; not cloud-native |
