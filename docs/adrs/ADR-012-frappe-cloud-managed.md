# ADR-012 — Frappe Cloud (Managed) Over Self-Host

| Field | Value |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-05-09 |
| **Deciders** | Aditya Chilka (CEO) |
| **Links** | [development-plan.md §3](../development-plan.md) · [ADR-001](ADR-001-hybrid-erpnext-nextjs.md) · [ADR-005](ADR-005-nic-irp-only.md) · [deploy-process runbook](../runbooks/deploy-process.md) · [rollback runbook](../runbooks/rollback.md) · [backup-restore runbook](../runbooks/backup-restore.md) · [incident-response runbook](../runbooks/incident-response.md) |

---

## Context

ERPNext (Frappe) requires a specific hosting environment: a Linux server with Python 3.11+, Node.js, Redis, a database (MariaDB or Postgres), Nginx, and the `bench` CLI to manage apps, sites, and background workers. Managing this stack self-hosted requires ongoing attention: OS patches, ERPNext version upgrades via `bench update`, database backups, Redis failover, and SSL certificate renewal.

Frappe Cloud is the managed hosting service operated by Frappe Technologies (the ERPNext creators). It abstracts the entire bench management layer: one-click ERPNext version upgrades, automated daily backups, managed Postgres, SSL, and a private bench with dedicated resources.

The build is solo (Aditya + AI agents at 2 hrs/day). Every hour spent on DevOps is an hour not spent on product features.

---

## Decision

Use **Frappe Cloud managed private bench** for ERPNext hosting. No self-hosted VM, no manual bench management, no DIY backup scripts. The Frappe Cloud dashboard is the sole interface for ERPNext infrastructure operations.

---

## Rationale

**What Frappe Cloud eliminates:**

| Ops task | Self-hosted effort | Frappe Cloud |
|---|---|---|
| ERPNext version upgrades | `bench update` + test + rollback plan, ~2–4 hrs/upgrade | One-click in dashboard; Frappe tests compatibility |
| OS/Python/Node security patches | Manual, monthly, risk of breaking bench environment | Managed by Frappe Cloud team |
| Database backups | DIY cron + S3 script + restore testing | Automated daily backups, one-click restore, downloadable |
| SSL certificate renewal | Certbot cron or manual | Managed, auto-renewed |
| Redis management | Install, configure, monitor, failover | Fully managed, included |
| `india_compliance` app updates | Manual `bench get-app --branch` + compatibility test | Managed app update in dashboard |

At 2 hrs/day solo build velocity, eliminating 4–8 hrs/month of DevOps tasks is material — that is 2–4 sprint-days per month recovered for product work.

**Cost analysis:**

| Option | Monthly cost (₹) | DevOps hrs/mo | Risk |
|---|---|---|---|
| Frappe Cloud private bench (2 vCPU / 4 GB) | ~4,000 | ~0 | Low |
| DigitalOcean droplet (4 vCPU / 8 GB) + self-managed bench | ~2,400 | ~4–6 | Medium-High |
| AWS EC2 t3.medium + RDS + ElastiCache | ~3,500 | ~6–8 | High |

The ₹1,600/mo premium over a DigitalOcean self-managed bench buys approximately 5 hrs of DevOps time monthly. For a solo CEO/developer at ₹0 explicit cost but high opportunity cost, this is a straightforward trade.

**GPL escape hatch — no additional lock-in:**

ERPNext is GPL-licensed. Frappe Cloud does not create lock-in beyond what self-hosting would: the full database export is available on demand from the Frappe Cloud dashboard at any time. Custom DocTypes live in our own app repo (`apps/erpnext-custom`), not in ERPNext core. Migration to self-hosted or another managed provider is always possible with a DB export + bench restore, documented in [rollback runbook](../runbooks/rollback.md).

**ERPNext upgrade process on Frappe Cloud:**

1. Apply upgrade on the Frappe Cloud staging bench.
2. Run our custom app's compatibility test suite against the upgraded staging.
3. Verify `india_compliance` app version compatibility with the new ERPNext version.
4. Apply to production bench during off-hours (Saturday morning, no invoices in flight).
5. If issues arise, roll back via Frappe Cloud one-click restore — detailed in [rollback runbook](../runbooks/rollback.md).

---

## Consequences

**Positive**
- Zero ops overhead for ERPNext infrastructure; all sprint capacity goes to product.
- Automated daily backups with one-click restore — critical for a financial system.
- ERPNext and `india_compliance` upgrades testable on staging before production.
- Frappe Technologies monitors the infrastructure; no 2 AM server alerts for the CEO.

**Negative / Risks**
- ₹4,000/mo fixed cost regardless of usage — no scale-to-zero. Accepted given ops savings.
- Single vendor dependency for ERPNext hosting. Mitigated by: GPL license, full DB export always available, custom app in our repo, migration path documented in [rollback runbook](../runbooks/rollback.md).
- Frappe Cloud outage affects ERPNext availability. Mitigated by: Frappe Cloud published SLA; operations that fail during an outage are queued (IRN retry per [ADR-005](ADR-005-nic-irp-only.md)); incident response steps in [incident-response runbook](../runbooks/incident-response.md).
- Private bench has fixed compute (2 vCPU / 4 GB). If heavy GSTR-2B reconciliation or BOM costing jobs spike CPU, upgrade requires a Frappe Cloud plan change. Monitor P95 CPU; upgrade plan if it exceeds 70% sustained for more than 1 hr/day.

---

## Alternatives Considered

| Option | Why rejected |
|---|---|
| DigitalOcean self-managed bench | ₹1,600/mo saving costs 4–6 hrs/mo DevOps; not worth it for solo build at 2 hrs/day |
| AWS EC2 + RDS + ElastiCache | Higher cost, more complexity, no ERPNext-specific managed upgrade tooling |
| Frappe Cloud shared bench | Shared resources; noisy-neighbour risk for a financial system; private bench worth the premium |
| Render / Railway for ERPNext | Not designed for bench-based ERPNext deployment; no `bench` CLI support |
| Hetzner VPS self-managed | Cheapest compute, highest ops burden; no managed DB; India network latency for Frappe REST calls |
