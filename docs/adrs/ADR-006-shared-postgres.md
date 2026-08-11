# ADR-006 — Single Postgres for Frappe + app_* Schema

| Field | Value |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-05-09 |
| **Deciders** | Aditya Chilka (CEO) |
| **Links** | [development-plan.md §9](../development-plan.md) · [ADR-001](ADR-001-hybrid-erpnext-nextjs.md) · [ADR-009](ADR-009-org-id-from-day-1.md) · [backup-restore runbook](../runbooks/backup-restore.md) · [deploy-process runbook](../runbooks/deploy-process.md) |

---

## Context

The hybrid architecture ([ADR-001](ADR-001-hybrid-erpnext-nextjs.md)) requires both ERPNext (Frappe) and the custom Next.js application to persist data. Frappe can run on either MariaDB (its historical default) or Postgres (supported natively since v14, stable in v15). Our custom application layer needs tables for: `app_org`, `app_project`, `app_project_milestone`, `app_bom_version`, `app_bom_line`, `app_time_entry`, `app_expense`, `app_approval`, `app_notification`, `app_audit_log`.

Two topology options evaluated:

1. **Shared Postgres** — Frappe and Next.js app on the same managed Postgres instance, separated by schema prefix (`app_*` vs Frappe's `tab*` tables).
2. **Separate databases** — Frappe on its own DB instance (MariaDB on Frappe Cloud, or Postgres separately), Next.js app on a separate managed Postgres.

---

## Decision

Use a **single managed Postgres instance** with schema separation:
- Frappe uses the default Postgres schema managed by Frappe Cloud.
- Custom app tables live in the `app_` prefixed namespace, managed by our own migrations (Alembic or Flyway).
- Reporting/analytics views (`rpt_*`) join across both namespaces in the same connection.
- A Postgres role `app_user` has `SELECT` on all Frappe tables and `ALL PRIVILEGES` on `app_*` tables only.

---

## Rationale

**Why Postgres over MariaDB for Frappe:**
- Frappe Cloud supports Postgres natively on v15. Choosing Postgres from day 0 avoids a MariaDB-to-Postgres migration later when custom reporting needs grow.
- Our `app_*` tables benefit from Postgres-specific features: `JSONB` for `alternates_json` in `app_bom_line`, `GENERATED ALWAYS AS` columns for computed totals, `pg_trgm` for fuzzy customer name search, window functions for ageing receivables.
- A single Postgres instance means Next.js server makes one connection and can JOIN across Frappe tables and `app_*` tables in a single SQL query — essential for CEO dashboard tiles that combine invoice totals with project milestones and approval states.

**Why shared instance over separate databases:**

- **Cross-schema JOINs**: The CEO dashboard requires joining ERPNext `tabSales Invoice` rows with `app_project` and `app_approval` rows. With shared Postgres this is one SQL query with a schema-qualified JOIN. With separate databases it requires an application-layer merge: fetch from two sources, paginate manually, handle NULL mismatches — slower, more error-prone, impossible to sort or filter on combined columns.
- **Transactional consistency**: When a Frappe webhook signals invoice submission and we must write an `app_audit_log` row, a shared Postgres allows both writes in a single transaction. Cross-DB atomic writes require distributed transaction patterns (two-phase commit or sagas) — unjustifiable for this scale.
- **Cost**: One Postgres instance (16 GB, single AZ, Frappe Cloud managed) at ~₹1,200/mo vs two instances at ~₹2,400/mo. The ₹1,200/mo saving funds Resend email for a year.
- **Ops simplicity**: One backup target, one connection pool, one point-in-time restore path per [backup-restore runbook](../runbooks/backup-restore.md). Two databases double every operational action.

**Schema separation safety:**
- Our `app_*` migrations never touch Frappe-managed tables. Frappe's ORM is the only writer to `tab*` tables; Next.js only `SELECT`s from them via the `app_user` role.
- `app_*` tables reference ERPNext documents by name (a `VARCHAR` like `"RC/2026-27/0001"`) rather than by Postgres FK — so physical separation of the two schemas to different instances later is possible without cascading FK changes.
- Frappe Cloud upgrades that run `ALTER TABLE` on `tab*` tables do not affect our `app_*` schema.

---

## Consequences

**Positive**
- Single-query cross-schema reporting; CEO dashboard tiles run in one SQL round-trip.
- Atomic audit log writes alongside Frappe webhook event processing.
- One backup, one restore path, one connection pool.
- ~₹1,200/mo cost saving vs two instances.
- `pg_trgm` and `JSONB` available for app-layer features.

**Negative / Risks**
- Frappe Cloud controls the Postgres instance; our schema migrations must be applied without conflicting with Frappe's own migrations. Mitigated by strict schema prefix separation and the read-only `app_user` role on Frappe tables.
- If Frappe Cloud ever needs to migrate or shard its DB, our tables are co-located. Mitigated by the no-FK-into-Frappe design — physical separation is always possible.
- Single instance is a single availability zone failure point. Mitigated by Frappe Cloud's managed HA Postgres and point-in-time restore per [backup-restore runbook](../runbooks/backup-restore.md).

---

## Alternatives Considered

| Option | Why rejected |
|---|---|
| Frappe on MariaDB + separate app Postgres | Two DBs; no cross-schema JOINs; application-layer joins for every dashboard query; no atomic writes across systems |
| Frappe Postgres + separate app Postgres | Same cross-join problem; double cost; double backup surface |
| All custom data as Frappe DocTypes | Cannot use Postgres-specific column types in Frappe ORM; Frappe API is the only query path; reporting views impossible without Frappe query overhead |
