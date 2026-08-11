# Runbook: Incident Response

| Field | Value |
|---|---|
| **Owner** | Aditya Chilka (CEO / primary on-call) |
| **Last updated** | 2026-05-09 |
| **Links** | [ADR-005](../adrs/ADR-005-nic-irp-only.md) · [ADR-007](../adrs/ADR-007-pwa-not-native.md) · [ADR-012](../adrs/ADR-012-frappe-cloud-managed.md) · [deploy-process](deploy-process.md) · [rollback](rollback.md) · [backup-restore](backup-restore.md) |

---

## Roles

| Role | Person | Contact | Responsibility |
|---|---|---|---|
| **Incident Commander** | Aditya Chilka | aditya@rapidcircuitry.com · +91-6301406645 | Declares severity; coordinates response; approves rollback or data restore |
| **Accountant** | TBD (onboarded SPRINT_05) | accounts@rapidcircuitry.com | Reports business impact; validates financial data integrity after recovery |
| **AI Agent Support** | Claude Code agents | Invoked via Claude Code CLI | Code investigation, hotfix authoring, log analysis |

_Solo operation: Aditya holds all roles until a second engineer joins._

---

## Severity Levels

| Level | Definition | Target response | Examples |
|---|---|---|---|
| **SEV-1 — Critical** | Production fully down or financial data corrupted | Immediate; drop everything | ERPNext unreachable; Postgres unrecoverable; all invoice submits failing; IRN queue stuck > 1 hr |
| **SEV-2 — High** | Core feature broken for all users; data at risk | Within 1 hour | PDF generation down; magic links not delivering; GSTR-2B fetch failing; cash dashboard showing wrong balance |
| **SEV-3 — Medium** | Feature degraded but workaround exists | Within 4 business hours | NIC IRP downtime (retry queue active); Kotak CSV import failing; single user cannot log in |
| **SEV-4 — Low** | Minor UI issue; cosmetic bug; non-blocking | Next sprint | Wrong label on a tile; formatting error in PDF footer; slow dashboard load |

---

## Triage Steps

### Step 1 — Detect

Incidents are detected via:
- **Sentry** alert (error rate spike, new unhandled error class).
- **Vercel** deployment failure notification.
- **Frappe Cloud** bench status alert (email from Frappe Technologies).
- **CEO dashboard** IRP status banner turns red.
- **User report** (accountant emails or calls Aditya).
- **BullMQ dead-letter queue** alert: `irn-retry` exhausted all retries.

### Step 2 — Assess Severity

Answer these questions in order:

1. Are financial transactions (invoices, payments, GRNs) being lost or corrupted? → **SEV-1** if yes.
2. Are users unable to log in or access the system? → **SEV-1** if all users; **SEV-2** if one user.
3. Is NIC IRP down? → **SEV-3** — retry queue is active per [ADR-005](../adrs/ADR-005-nic-irp-only.md); invoices are queued, not lost.
4. Is ERPNext unreachable? → **SEV-1** if invoice submits fail; **SEV-2** if only reporting is affected.
5. Is `pdf-svc` (Render) down? → **SEV-2** — invoices cannot be generated or sent.

### Step 3 — Communicate

- Within 5 minutes of detection: note the incident start time, symptom, and initial severity in a dated text file or email thread.
- For SEV-1/2: notify the accountant if their work is affected.
- For SEV-1 involving financial data: **do NOT attempt fixes that modify data** without confirming a recent backup exists first.

### Step 4 — Investigate

Gather evidence before changing anything:

```bash
# Vercel production logs (last 1 hour)
vercel logs --app rapidcircuitry-web --since 1h

# Render pdf-svc logs
# Log into render.com → pdf-svc service → Logs tab

# Frappe Cloud bench status
# Log into frappecloud.com → your bench → Status tab

# NIC IRP health check
curl -s https://einvoice1.gst.gov.in/othersystem/version
# Expected: HTTP 200 with version JSON; anything else = IRP issue

# Postgres active queries (via Frappe Cloud DB console or direct)
# SELECT state, query, now() - query_start AS duration
# FROM pg_stat_activity WHERE state != 'idle' ORDER BY duration DESC LIMIT 20;

# BullMQ irn-retry queue depth
# Upstash Redis console → Queue: irn-retry → waiting / failed counts
```

### Step 5 — Contain

Apply the least-invasive fix first:

| Symptom | First action |
|---|---|
| Vercel deployment broken | Roll back to last good deployment — see [rollback runbook](rollback.md) |
| ERPNext / Frappe Cloud down | Check `frappecloud.com/status`; if their outage, wait and monitor; open support ticket if > 15 min |
| `pdf-svc` (Render) unresponsive | Redeploy last known-good image from Render dashboard → Manual Deploy |
| NIC IRP down | Confirm retry queue is active; inform accountant that invoice dispatch is queued, not lost; monitor IRP health banner |
| Postgres unreachable | Check Frappe Cloud status; if our migration caused it, restore from backup — see [backup-restore runbook](backup-restore.md) |
| Magic links not arriving | Check Resend dashboard for delivery failures; confirm `RESEND_API_KEY` is set in Vercel production env |
| Wrong financial data on dashboard | **Do NOT auto-correct data.** Capture screenshot + Sentry trace; investigate root cause before any DB write |
| Auth.js sessions all invalidated | Check `AUTH_SECRET` env var in Vercel — if rotated without re-deploying, users are logged out; redeploy resolves |

### Step 6 — Resolve

- Apply fix via PR → merge to `main` → Vercel auto-deploys.
- For hotfixes that cannot wait for PR: Aditya merges directly to `main` with `[HOTFIX]` prefix in the commit message; a follow-up PR with tests is opened within 24 hours.
- Verify the fix resolves the symptom using the same detection method that surfaced the incident.
- Mark the Sentry issue resolved; note the fix in the incident log.

### Step 7 — Post-Mortem

Required for SEV-1 and SEV-2. Optional for SEV-3. Not required for SEV-4.

Complete the post-mortem template below within 48 hours of resolution. Store as `docs/post-mortems/YYYY-MM-DD-title.md`.

---

## Post-Mortem Template

```markdown
## Incident Post-Mortem — [YYYY-MM-DD] [Short title]

**Severity**: SEV-X
**Duration**: HH:MM (detected YYYY-MM-DD HH:MM IST → resolved HH:MM IST)
**Impact**: [Who was affected; what could not be done; any financial data at risk]

### Timeline (IST)
- HH:MM — [Event / detection]
- HH:MM — [Action taken]
- HH:MM — [Resolution confirmed]

### Root cause
[One paragraph: what broke, why it broke, what chain of events led to the incident.]

### What went well
- [Item]

### What went wrong / slow
- [Item]

### Action items
| Action | Owner | Due date |
|---|---|---|
| [Specific preventive action] | Aditya | YYYY-MM-DD |

### Metrics
- Time to detect: N min
- Time to resolve: N min
- Invoices affected (queued / lost / none): N
- IRN retry queue depth at peak: N
- Users impacted: N
```

---

## Common Incidents Quick Reference

| Incident | Severity | First action |
|---|---|---|
| NIC IRP down | SEV-3 | Confirm retry queue active; inform accountant; monitor health banner |
| Vercel deploy failed | SEV-2 | Roll back via Vercel dashboard — [rollback runbook](rollback.md) |
| `pdf-svc` (Render) unresponsive | SEV-2 | Redeploy last image from Render dashboard |
| Magic links not delivered | SEV-2 | Check Resend dashboard; verify `RESEND_API_KEY` in Vercel env |
| Wrong invoice number (duplicate/gap) | SEV-1 | Do NOT edit `app_document_sequence` manually; investigate root cause first |
| `app_audit_log` rows missing | SEV-2 | Check Sentry for failed `INSERT` errors; rows cannot be retroactively added |
| Frappe Cloud bench down | SEV-1/2 | Check `frappecloud.com/status`; open support ticket if > 15 min |
| ERPNext journal entries wrong | SEV-1 | Do not reverse journals without CA sign-off; capture GL report first |
