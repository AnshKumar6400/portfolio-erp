# Runbook: Deploy Process

| Field | Value |
|---|---|
| **Owner** | Aditya Chilka (CEO / engineer) |
| **Last updated** | 2026-05-09 |
| **Links** | [ADR-003](../adrs/ADR-003-weasyprint-pdf.md) · [ADR-012](../adrs/ADR-012-frappe-cloud-managed.md) · [rollback](rollback.md) · [secret-rotation](secret-rotation.md) · [incident-response](incident-response.md) |

---

## Overview — Three Deploy Targets

| Service | Platform | Deploy trigger | Rollback method |
|---|---|---|---|
| `apps/web` (Next.js) | Vercel | Push to `main` branch | Vercel dashboard → Deployments → Promote previous |
| `apps/pdf-svc` (FastAPI + WeasyPrint) | Render | Push to `main` (Render auto-deploy) | Render dashboard → Manual Deploy → select previous commit |
| ERPNext + `apps/erpnext-custom` | Frappe Cloud | Manual: Frappe Cloud dashboard → App update | Frappe Cloud → restore from daily backup |

**Standing rule: No production deployment on Fridays.** If a critical deploy is needed on a Friday, escalate and defer to Monday unless it is a SEV-1 hotfix.

---

## 1 — apps/web (Next.js on Vercel)

### Normal deploy flow

```
feature-branch → PR → CI checks pass → merge to main → Vercel auto-deploys production
```

1. Open a PR from your feature branch to `main`.
2. Vercel auto-generates a **preview URL** for the PR — test it manually for any UI-impacting changes.
3. CI checks must pass: `pnpm -r run build`, `pnpm -r run test`, `pnpm -r run lint`.
4. Merge to `main` → Vercel production deployment starts automatically.
5. Verify: Vercel dashboard → Deployments → confirm "Ready" status. Check Sentry for new errors in the first 5 minutes post-deploy.

### Environment variables (Vercel dashboard)

| Variable | Scope | Description |
|---|---|---|
| `DATABASE_URL` | Production + Preview | Postgres connection string (Frappe Cloud managed) |
| `AUTH_SECRET` | Production + Preview | Auth.js JWT signing secret — rotate per [secret-rotation runbook](secret-rotation.md) |
| `RESEND_API_KEY` | Production + Preview | Resend transactional email API key |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Production + Preview | VAPID public key for Web Push (safe to expose in client) |
| `VAPID_PRIVATE_KEY` | Production + Preview | VAPID private key — server-side only, never in client bundle |
| `NIC_IRP_SANDBOX` | **Preview only** | Set `true` on preview/staging; `false` on production |
| `NIC_IRP_USERNAME` | Production + Preview | NIC IRP API username |
| `NIC_IRP_PASSWORD` | Production + Preview | NIC IRP API password — rotate per [secret-rotation runbook](secret-rotation.md) |
| `FRAPPE_API_KEY` | Production + Preview | Frappe REST API key |
| `FRAPPE_API_SECRET` | Production + Preview | Frappe REST API secret |
| `PDF_SVC_URL` | Production + Preview | Internal URL of `pdf-svc` on Render |
| `UPSTASH_REDIS_URL` | Production + Preview | Upstash Redis connection URL for BullMQ |
| `SENTRY_DSN` | Production | Sentry project DSN |

### Branch protection

- `main`: auto-deploys to production on every merge. Do not push directly to `main`; always use a PR.
- All other branches: deploy to preview URLs only; `NIC_IRP_SANDBOX=true` on preview.

---

## 2 — apps/pdf-svc (FastAPI + WeasyPrint on Render)

### Normal deploy flow

```
Merge to main → Render auto-deploy webhook → Docker build → new instance starts
→ health check GET /health → if pass: old instance drained → if fail: Render auto-rollback
```

1. Render is configured with **Auto-Deploy: Yes** on `main` branch.
2. Build: `pip install -r requirements.txt` (or `docker build` if using Dockerfile).
3. Start: `uvicorn main:app --host 0.0.0.0 --port 8000`.
4. Health check: `GET /health` must return `{"status":"ok"}` within 30 seconds.
5. If health check fails after 3 retries: Render automatically promotes the previous deploy.

### Manual deploy

```bash
# Log into render.com → pdf-svc service → Manual Deploy → Deploy latest commit
# Or specify a commit SHA for a pinned deploy

# Post-deploy verification
curl -X POST https://<render-url>/render \
  -H 'Content-Type: application/json' \
  -d '{"type":"letterhead_only"}' \
  -o /tmp/test.pdf
echo "PDF size: $(wc -c < /tmp/test.pdf) bytes"
# Expected: > 5000 bytes (non-empty valid PDF)
```

### Environment variables on Render

| Variable | Description |
|---|---|
| `APP_CONFIG_API_URL` | URL to fetch company config overrides from Next.js API |
| `VERCEL_BLOB_BASE_URL` | Base URL for Vercel Blob (logo asset fetch) |
| `SENTRY_DSN` | Sentry DSN for pdf-svc error tracking |

---

## 3 — ERPNext + erpnext-custom (Frappe Cloud)

### ERPNext version upgrade

**One day before (staging):**
1. Frappe Cloud dashboard → your bench → **Clone to staging bench**.
2. Apply ERPNext upgrade on staging bench via Frappe Cloud dashboard.
3. Run custom app test suite against staging:
   ```bash
   bench --site caropet.frappecloud.com run-tests --app rapidcircuitry_custom
   ```
4. Check `india_compliance` GitHub releases for compatibility with the new ERPNext version.
5. Smoke-test: create a test quotation, submit a test invoice, verify GSTIN auto-validation.

**Production upgrade (Saturday morning, not Friday):**
1. Frappe Cloud → production bench → **Upgrade ERPNext** → select target version.
2. Frappe Cloud runs migrations and restarts automatically.
3. Verify: ERPNext → Company record → GSTIN and `india_compliance` settings intact.
4. Run `apps/web` smoke test against production Frappe REST API.
5. If anything fails → [rollback runbook](rollback.md) § Frappe Cloud.

### Custom app (`apps/erpnext-custom`) update

1. Merge custom app changes to `main` in the monorepo.
2. Frappe Cloud → bench → Apps → `rapidcircuitry_custom` → **Pull and Migrate**.
   - This runs `git pull` + `bench migrate` on the bench.
3. Verify: check ERPNext for new custom DocType fields; run a test invoice creation.

### `india_compliance` app update

1. Frappe Cloud → bench → Apps → `india_compliance` → **Update**.
2. After update: verify IRN generation in sandbox mode (`NIC_IRP_SANDBOX=true` on preview bench).
3. Review `india_compliance` changelog for breaking changes to GST return formats or IRP API endpoints.

---

## 4 — Database Migrations (`app_*` schema)

`app_*` tables are managed by Alembic, independent of Frappe's own migrations.

```bash
# Check current migration version
alembic current

# Run pending migrations
alembic upgrade head

# Preview pending migrations (dry run)
alembic upgrade head --sql | head -50
```

**Before running on production:**
1. Confirm Frappe Cloud daily backup was taken today.
2. Run on staging bench first.
3. Destructive migrations (DROP COLUMN, DROP TABLE): require explicit review + a monitored deploy window.

---

## 5 — Pre-Production Checklist

Before any production deploy touching financial flows:

- [ ] CI green: `pnpm -r run build`, `pnpm -r run test`, `pnpm -r run lint`.
- [ ] Vercel preview URL manually tested for affected user flows.
- [ ] `NIC_IRP_SANDBOX=false` confirmed in Vercel **Production** environment variables only.
- [ ] No secrets committed to git (`git log --all -S "RESEND_API_KEY" --oneline` returns nothing).
- [ ] Sentry: no open unresolved SEV-1/2 errors before deploying.
- [ ] Deploy day: Monday–Thursday only.
- [ ] Deploy time: prefer 09:00–11:00 IST (before active business hours) or 18:00–19:00 IST.

---

## 6 — Post-Deploy Verification

After every production deploy:

1. Vercel dashboard → Deployments → confirm "Ready" status.
2. Log into production app → CEO dashboard loads without error.
3. Sentry → Last 5 minutes → no new unhandled error class.
4. Render `pdf-svc` health: `curl https://<render-url>/health` → `{"status":"ok"}`.
5. NIC IRP health banner on CEO dashboard: shows "IRP: OK" (green).
6. If anything wrong: [rollback runbook](rollback.md) immediately — do not attempt fixes under time pressure without first rolling back.
