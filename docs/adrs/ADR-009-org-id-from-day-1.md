# ADR-009 — Plumb org_id Everywhere from Day 1

| Field | Value |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-05-09 |
| **Deciders** | Aditya Chilka (CEO) |
| **Links** | [development-plan.md §5 Phase 4](../development-plan.md) · [ADR-004](ADR-004-authjs-email-otp.md) · [ADR-006](ADR-006-shared-postgres.md) · [SPRINT_00](../sprints/SPRINT_00.md) |

---

## Context

The system is built initially as a single-tenant application for Caropet Technologies. However, the explicit product goal is to productize it for other electronics SMBs in India (Phase 4+). Multi-tenancy is the most invasive refactor possible if deferred: every query, every API call, every cached value, and every background job must gain a tenant discriminator. Adding `org_id` retroactively to 80+ tables and 200+ query sites in a production financial system — while maintaining data integrity and zero downtime — is the kind of migration that takes months and introduces subtle data-leak bugs between tenants.

The alternative is to plumb `org_id` into the data model, API layer, session, and background jobs from the very first commit, even though today there is exactly one tenant (Caropet, `org_id = 1`).

---

## Decision

Every `app_*` table includes an `org_id` column (non-null, indexed, FK to `app_org`). Every query in the application layer includes a `WHERE org_id = :org_id` clause. The `org_id` is embedded in the Auth.js JWT ([ADR-004](ADR-004-authjs-email-otp.md)) and injected into every Server Action, Route Handler, and background job context. The `app_org` table has exactly one row today (`id = 1, slug = 'caropet'`).

---

## Rationale

**The cost of adding org_id now is near zero:**

- In a greenfield build, adding `org_id BIGINT NOT NULL DEFAULT 1 REFERENCES app_org(id)` to every `CREATE TABLE` statement takes 30 seconds per table. The Alembic/Flyway migration is written once.
- The query wrapper adds one `WHERE` clause per query site — a one-line change in a typed query builder, enforced as a non-optional parameter so forgetting it is a TypeScript compile error ([ADR-008](ADR-008-zod-at-boundaries.md)).
- The Auth.js `signIn` callback already runs custom logic to inject `role`; adding `org_id` to the same callback is a 2-line addition.
- Background jobs (IRN retry, GSTR-2B sync, bank statement parse) already need a context object; adding `org_id` to that context is zero marginal effort.

**The cost of retrofitting org_id later is extremely high:**

- Every `app_*` table needs an `ALTER TABLE ... ADD COLUMN org_id` migration. On a production table with tens of thousands of invoice rows, this requires a careful online schema change (pg_repack or lock-free DDL) to avoid downtime.
- Every query must be audited — missing a single `WHERE org_id = ?` creates a data leak where one tenant sees another's invoices. This is a GDPR and contractual liability.
- Every cached value (TanStack Query keys, Redis keys) must include `org_id` as a cache key segment. Missing one means a cross-tenant cache hit — wrong data served to the wrong customer.
- Every background job must be scoped — a GSTR-2B sync job without `org_id` scope would mix invoices from multiple tenants into one reconciliation run.
- The retrofit migration must be done with zero data loss on live financial data — the highest-risk migration class possible.

**Single-tenant operation today is not complicated by org_id:**

- All queries today filter by `org_id = 1`. This is the same as no filter from a result-set perspective.
- The Postgres query planner treats `WHERE org_id = 1` on an indexed column as a near-free lookup. No performance impact at this data volume.
- Every query is explicitly tenant-scoped, which is actually better documentation of intent than implicit global scope.

**Frappe/ERPNext boundary:**

- Frappe manages its own schema and does not use `org_id`. Cross-schema queries always scope the `app_*` side: `JOIN app_project p ON p.frappe_customer_name = si.customer AND p.org_id = :org_id`.
- Frappe is a single-tenant install per Frappe Cloud bench, so its data is inherently scoped to one tenant.
- When productizing (Phase 4), each new customer tenant gets their own Frappe Cloud bench; the shared Postgres `app_*` tables are partitioned by `org_id`.

---

## Consequences

**Positive**
- Phase 4 multi-tenancy refactor is reduced to: adding a new `app_org` row, provisioning a new Frappe bench, and updating the auth flow. No schema changes required.
- Every query is explicitly tenant-scoped from day 1 — easier to audit for data isolation correctness during a security review.
- `org_id` in JWT means Edge Middleware can enforce tenant isolation before any DB query runs.

**Negative / Risks**
- Slight boilerplate: every query site includes `WHERE org_id = :org_id`. Mitigated by a typed query-builder wrapper that requires `org_id` as a non-optional parameter — forgetting it is a TypeScript compile error.
- Joins with Frappe tables need a comment annotation (`-- frappe: implicitly scoped by bench`) to make clear they are inherently single-tenant. Documented in the code review checklist.

---

## Alternatives Considered

| Option | Why rejected |
|---|---|
| Defer org_id to Phase 4 | Retroactive migration on live financial data is the highest-risk change class; cost is near-zero now vs months of migration work later |
| Row-level security (Postgres RLS) | Excellent complement but not a substitute — RLS still requires an `org_id` column and per-table policy; adds policy management overhead for a solo build |
| Separate Postgres schema per tenant | Not compatible with shared analytics views; schema proliferation unmanageable at 50+ tenants |
