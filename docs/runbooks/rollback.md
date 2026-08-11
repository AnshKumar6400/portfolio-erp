# Runbook: Rollback

| Field | Value |
|---|---|
| **Owner** | Aditya Chilka (CEO / engineer) |
| **Last updated** | 2026-05-09 |
| **Links** | [ADR-012](../adrs/ADR-012-frappe-cloud-managed.md) · [deploy-process](deploy-process.md) · [backup-restore](backup-restore.md) · [incident-response](incident-response.md) |

---

## When to Roll Back

Roll back immediately if, within 15 minutes of a production deploy, any of the following are true:

- Sentry shows a new unhandled error class affecting > 5% of requests.
- Invoice submissions are failing (HTTP 5xx from Frappe REST or pdf-svc).
- CEO dashboard is showing incorrect financial data.
- Auth.js logins are failing for all users.
- NIC IRP calls fail — and the failure started exactly at deploy time (not a pre-existing IRP outage).

**Do not attempt to fix-forward under time pressure.** Roll back first; investigate and fix in a separate PR with a test that would have caught the failure.

---

## Layer 1 — apps/web (Vercel)

Vercel keeps full deployment history. Rollback takes approximately 60 seconds and requires no rebuild.

### Via Vercel Dashboard (fastest)

1. Log into `vercel.com` → your project → **Deployments** tab.
2. Identify the last known-good deployment (the one before the problematic deploy).
3. Click the three-dot menu on that deployment → **Promote to Production**.
4. Vercel instantly routes all traffic to the previous deployment.
5. Verify: open the production URL; confirm the issue is gone; watch Sentry for 5 minutes.

### Via Vercel CLI

```bash
# List recent production deployments
vercel ls --prod

# Promote a specific previous deployment to production
vercel promote <previous-deployment-url>
```

### Environment variable rollback

If the issue is a changed environment variable (not a code change):

1. Vercel dashboard → Project → Settings → Environment Variables.
2. Find the changed variable → **Edit** → restore the previous value.
3. Click **Redeploy** on the current deployment to pick up the restored value (env var changes require a redeploy).

---

## Layer 2 — apps/pdf-svc (Render)

### Via Render Dashboard

1. Log into `render.com` → `pdf-svc` service → **Deploys** tab.
2. Find the last known-good deploy.
3. Click that deploy → **Rollback to this deploy**.
4. Render redeploys the previous Docker image; health check at `/health` runs automatically.
5. Verify: `curl https://<render-url>/health` → `{"status":"ok"}`.

### Via Manual Deploy (specific commit SHA)

```bash
# Render dashboard → Manual Deploy → enter the commit SHA of the last good deploy
# Monitor the deploy log for "Application startup complete"
```

---

## Layer 3 — ERPNext / Frappe Cloud

### Rollback after failed ERPNext version upgrade

1. Frappe Cloud dashboard → bench → **Backups** tab.
2. Select the most recent backup taken **before** the upgrade (Frappe Cloud takes an automatic backup before any upgrade).
3. Click **Restore** → confirm. Frappe Cloud stops the bench, restores DB and files, restarts automatically.
4. Verify: ERPNext → Company record, GSTIN, `india_compliance` settings intact.
5. Verify `apps/web` can reach Frappe REST API: `curl https://<bench-url>/api/resource/Company`.

### Rollback after failed custom app update

The custom app is deployed via `git pull` + `bench migrate`. To roll back:

```bash
# Via Frappe Cloud terminal (SSH access)
cd apps/rapidcircuitry_custom
git log --oneline -5           # identify the previous known-good commit
git checkout <previous-sha>
bench --site caropet.frappecloud.com migrate
bench restart
```

If the migration introduced a destructive schema change (DROP COLUMN, DROP TABLE), restore from backup instead — see [backup-restore runbook](backup-restore.md).

---

## Layer 4 — Database Migrations (app_* schema / Alembic)

Alembic tracks migration state in the `alembic_version` table.

### Roll back one migration step

```bash
# Roll back the most recent migration
alembic downgrade -1

# Roll back to a specific revision ID
alembic downgrade <revision_id>

# Confirm current state
alembic current
```

### Destructive migrations (DROP TABLE, DROP COLUMN)

These **cannot be automatically reversed by Alembic**. If a destructive migration was applied to production:

1. Immediately stop `apps/web` (Vercel → promote previous deployment to halt new writes).
2. Restore the affected `app_*` tables from the Frappe Cloud Postgres point-in-time backup — see [backup-restore runbook](backup-restore.md).
3. Re-apply all non-destructive Alembic migrations that preceded the problematic one.
4. Redeploy `apps/web` after confirming the schema is correct.

---

## Layer 5 — Full Frappe Cloud Bench Restore (Last Resort)

Use only if ERPNext data is corrupted or a migration destroyed Frappe-managed tables.

1. Frappe Cloud dashboard → bench → **Backups** → select the target backup timestamp.
2. Click **Restore** → confirm. Frappe Cloud stops the bench, restores DB + files, restarts.
3. **Data loss warning**: any ERPNext transactions (invoices, journal entries, stock entries) created after the backup timestamp will be lost.
4. After restore: accountant must re-enter any transactions that occurred after the backup point (collect from email copies or paper records).
5. Re-run any `app_*` Alembic migrations that post-date the backup restore point.
6. Notify all users of the restore and the data re-entry requirement.

---

## Post-Rollback Checklist

After any rollback, verify before closing the incident:

- [ ] Production URL loads without errors.
- [ ] CEO dashboard shows correct financial data.
- [ ] Sentry: no new errors in the 5 minutes after rollback.
- [ ] NIC IRP health banner: green.
- [ ] `pdf-svc` health check: `{"status":"ok"}`.
- [ ] Accountant notified of the rollback and any transactions requiring re-entry.
- [ ] Incident post-mortem started per [incident-response runbook](incident-response.md).
- [ ] Root cause identified and documented before the failed change is re-attempted.
- [ ] New deploy of the fixed version includes a test that would have caught the original failure.
