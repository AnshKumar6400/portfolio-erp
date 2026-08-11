# ADR-010 — 8-Year Append-Only Audit Log per CGST §36

| Field | Value |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-05-09 |
| **Deciders** | Aditya Chilka (CEO) |
| **Links** | [development-plan.md §4 Compliance](../development-plan.md) · [SPRINT_03](../sprints/SPRINT_03.md) · [compliance-calendar runbook](../runbooks/compliance-calendar.md) · [data-export runbook](../runbooks/data-export.md) · [compliance checklist](../compliance/checklist.md) |

---

## Context

CGST Act §36 and the Income-Tax Act 2025 require books of accounts and supporting documents to be retained for a minimum of 8 years from the due date of the annual return. For FY 2026-27, records must be available until at least 31 December 2035.

"Books of accounts" under GST includes: invoices, debit/credit notes, delivery challans, purchase orders, goods receipt notes, payment vouchers, bank statements, and GSTR filings. Any post-submission alteration or deletion of a financial document is a compliance violation.

The system also needs an operational audit trail for:
- Every user action on a financial document (who submitted, who approved, who cancelled, from which IP).
- Every approval decision with actor, timestamp, IP, and reason.
- Every settings change (company config, document series, GST rates).
- Every IRN generation attempt (success or failure, NIC response payload).

---

## Decision

Implement an **append-only `app_audit_log` table** in Postgres with:

1. **No UPDATE or DELETE ever issued against this table** — enforced by the `app_user` Postgres role having only `INSERT` and `SELECT` on `app_audit_log`; no `UPDATE` or `DELETE` grant.
2. **Every financial document state transition** generates an audit log row at the application layer (not a DB trigger) with structured JSON context.
3. **Row structure**: `(id, org_id, event_type, entity_type, entity_id, actor_user_id, actor_ip, before_json, after_json, created_at TIMESTAMPTZ)` — all timestamps UTC.
4. **Retention**: rows are never deleted. Annual per-FY export to S3 Glacier-compatible cold storage every 1 April per [data-export runbook](../runbooks/data-export.md). Live Postgres retains current FY + 1 previous FY for fast lookup; older rows are archived but queryable via the export tool.

---

## Rationale

**Legal requirement — CGST §36:**

Under CGST §36, every registered person must retain accounts and records for 72 months (6 years) from the due date of the annual return. The Income-Tax Act 2025 requires 8 years for entities subject to tax audit. Caropet, as a Pvt Ltd company, retains for 8 years as the conservative standard. The audit log is the tamper-evidence layer over these records.

**Why append-only at the DB role level (not application level):**

Application-level "soft deletes" (`deleted_at`) are insufficient: a bug or a privileged user with DB access can `UPDATE deleted_at = NULL` to un-delete a record. The `app_user` Postgres role has no `UPDATE` or `DELETE` grant on `app_audit_log`. Even if application code has a bug that issues an `UPDATE`, the DB will reject it with a permission error — enforced at the database layer, not the application layer. This distinction matters in a compliance audit.

**Why application-layer logging (not DB triggers):**

- DB triggers produce opaque binary diffs. Application-layer logging produces structured JSON with human-readable field names and business context: `{ "event": "invoice_submitted", "invoice_number": "RC/2026-27/0042", "irn": "abc123..." }`.
- Triggers fire inside the DB transaction — if the application rolls back the transaction, the trigger log entry is also rolled back. Application-layer logging fires after a successful commit, producing a durable record that survives application-level rollbacks.
- Trigger-based CDC (Debezium, pgoutput) is an additional infrastructure component; overkill for this volume and a solo build.

**`before_json` / `after_json` pattern:**

Every settings change and document state change records the full document state before and after. This enables:
- Point-in-time reconstruction of any document's state at any moment in its history.
- Diff view in the UI for accountant or CA to review what changed and when.
- Compliance audit response: "show me invoice RC/2026-27/0042 at the moment it was submitted" — answered by querying `app_audit_log WHERE entity_id = 'RC/2026-27/0042' AND event_type = 'submitted'`.

**8-year retention strategy:**

| Layer | Contents | Retention |
|---|---|---|
| Live Postgres | Current FY + 1 previous FY | Rolling 2 FYs |
| S3 Glacier archive | Per-FY gzip JSONL export, SHA-256 verified | 8 years minimum |
| `app_audit_archive` table | Archive URL + SHA-256 + export timestamp | Permanent |

Annual archive job runs on 1 April each year, detailed in [data-export runbook](../runbooks/data-export.md) and tracked in [compliance-calendar runbook](../runbooks/compliance-calendar.md).

---

## Consequences

**Positive**
- CGST §36 and IT Act 2025 retention compliance is structurally enforced, not a process promise.
- Every financial document action is traceable: who, when, from where, before state, after state.
- Tamper-evidence via DB role permissions — not just application convention.
- `before_json`/`after_json` enables point-in-time document reconstruction for GST officer audits.

**Negative / Risks**
- `app_audit_log` grows at ~50–200 rows/day at Caropet's volume. At 8 years in live Postgres (2 FYs retained), this is ~36k–146k rows per FY — well within Postgres performance envelope with a `(org_id, entity_type, entity_id, created_at)` composite index.
- Annual archive job must not fail silently. Mitigated by: the job writes its own success/failure event to `app_audit_log` (meta-logging), and [compliance-calendar runbook](../runbooks/compliance-calendar.md) includes a manual verification step each April.
- `before_json`/`after_json` on large invoice objects can be verbose. Mitigated by storing only changed fields (diff patch) for routine edits; full snapshot reserved for submit/cancel/amend lifecycle events.

---

## Alternatives Considered

| Option | Why rejected |
|---|---|
| Soft deletes only (`deleted_at`) | Application-level; bypassed by direct DB access or application bug; not tamper-evident for a compliance audit |
| DB triggers for CDC | Opaque diffs; rolls back with transaction; requires extra infrastructure (Debezium) |
| External log service (Datadog, Logtail) | Logs are ephemeral and not structured for document-level point-in-time queries; 8-year retention is expensive in SaaS log tools; not queryable for compliance reconstructions |
| Separate audit database | Overkill for this volume; adds second DB connection; complicates atomic write-then-log pattern |
