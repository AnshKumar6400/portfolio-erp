# Runbook: Secret Rotation

| Field | Value |
|---|---|
| **Owner** | Aditya Chilka (CEO / engineer) |
| **Last updated** | 2026-05-09 |
| **Links** | [ADR-005](../adrs/ADR-005-nic-irp-only.md) · [ADR-004](../adrs/ADR-004-authjs-email-otp.md) · [deploy-process](deploy-process.md) · [compliance-calendar](compliance-calendar.md) · [incident-response](incident-response.md) |

---

## Rotation Schedule

| Secret | Where stored | Rotate | Impact of rotation |
|---|---|---|---|
| `AUTH_SECRET` (Auth.js JWT signing) | Vercel env | Annually or on compromise | All active user sessions invalidated; users must re-login |
| `NIC_IRP_PASSWORD` | Vercel env + Frappe Cloud env | Annually (NIC portal) or on compromise | IRN generation paused ~30 s during update |
| `RESEND_API_KEY` | Vercel env | Annually or on compromise | Brief email delivery pause ~30 s during Redeploy |
| `FRAPPE_API_KEY` / `FRAPPE_API_SECRET` | Vercel env | Annually or on Frappe user change | All Frappe REST calls fail until new value deployed |
| `VAPID_PRIVATE_KEY` | Vercel env | **Only on compromise** | All Web Push subscriptions invalidated; users must re-subscribe |
| `DATABASE_URL` | Vercel env + Frappe Cloud | Only on compromise or Postgres migration | All DB connections fail until updated across all services |
| `UPSTASH_REDIS_URL` | Vercel env | Only on compromise | BullMQ queue loses in-flight items if not drained first |

**All secrets live in environment variables only. Never commit to git. Never log to Sentry or console.**

---

## 1 — AUTH_SECRET (Auth.js JWT Signing Key)

**Effect**: All active user sessions are immediately invalidated on deploy. All logged-in users are logged out and must re-authenticate via magic link.

**Schedule off-hours** (e.g., Sunday 08:00 IST) and notify accountant in advance.

```bash
# Generate a new secure 32-byte random secret
openssl rand -base64 32
# Example output (synthetic): K8mP2xNqR7vL4dT9wE6jY3hF1cB5uZ0a==
```

Steps:
1. Copy the generated value.
2. Vercel dashboard → Project → Settings → Environment Variables → `AUTH_SECRET` → **Edit** → paste new value → save.
3. Apply to both **Production** and **Preview** environments.
4. Click **Redeploy** on the current production deployment to apply.
5. Verify: open production URL → confirm login page loads → test magic link for `aditya@rapidcircuitry.com` → confirm email arrives and session created.
6. Notify accountant: "You have been logged out — please log in again via the magic link in your email."

---

## 2 — NIC IRP Credentials

NIC IRP uses username + password. Credentials must be updated in both Vercel (Next.js) and Frappe Cloud (`india_compliance`) — keep them in sync.

**Steps:**
1. Log into `einvoice1.gst.gov.in` with GSTIN `36AAJCC4328F1ZR`.
2. Profile → Change Password → set a new strong password (min 8 chars, upper + lower + digit + special).
3. Update **Vercel** production env: `NIC_IRP_PASSWORD` → new value → Redeploy.
4. Update **Frappe Cloud** bench → Site Config → `IRP_PASSWORD` → new value → Restart bench.
5. Test: trigger a test IRN request from the accountant dashboard → confirm IRN received within 30 seconds.
6. Update local `.env.local` to match if used for development (do not commit).

**Sandbox credentials** are separate (NIC sandbox portal registration). Rotate sandbox separately; update Vercel **Preview** environment `NIC_IRP_PASSWORD`.

---

## 3 — RESEND_API_KEY

Used for all transactional email: magic links, invoice PDFs, OTP codes, approval notifications.

**Steps:**
1. Log into `resend.com` → API Keys → **Create API Key** → name it `rapidcircuitry-prod-YYYY-MM` → copy value.
2. Update Vercel: `RESEND_API_KEY` → new value → Redeploy.
3. Verify: trigger test magic link for `aditya@rapidcircuitry.com` → confirm email arrives within 30 seconds.
4. Delete the old API key from the Resend dashboard after confirming the new key works.

---

## 4 — FRAPPE_API_KEY / FRAPPE_API_SECRET

Frappe REST credentials are tied to a dedicated ERPNext API user (`api@rapidcircuitry.com`) — not the `Administrator` account.

**Steps:**
1. ERPNext → Settings → Users → select `api@rapidcircuitry.com` → API Access section → **Regenerate API Secret** → copy both `API Key` and `API Secret`.
2. Update Vercel: `FRAPPE_API_KEY` and `FRAPPE_API_SECRET` → Redeploy.
3. Test: `curl -H "Authorization: token <new-key>:<new-secret>" https://<bench-url>/api/resource/Company` → confirm HTTP 200.

---

## 5 — VAPID_PRIVATE_KEY

**Effect of rotation**: all existing Web Push subscriptions across all devices are invalidated. CEO and any other push subscribers must re-open `/app/settings/notifications` and re-grant push permission.

**Only rotate on confirmed compromise.** This is high-impact — coordinate with Aditya in advance.

```bash
# Generate a new VAPID key pair
npx web-push generate-vapid-keys
# Synthetic example output:
# Public Key:  BExamplePublicKey1234ABCdef...
# Private Key: xExamplePrivateKey5678XYZabc...
```

**Steps:**
1. Update Vercel: `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (new public key) and `VAPID_PRIVATE_KEY` (new private key) → Redeploy.
2. Clear all old push subscriptions from `app_notification` table (requires `app_admin` role — not `app_user`):
   ```sql
   DELETE FROM app_notification WHERE channel = 'push';
   ```
3. Notify CEO (Aditya): open PWA → `/app/settings/notifications` → "Enable Push Notifications" → re-grant permission → verify push arrives on phone.
4. Test: submit a test PO > ₹50,000 → confirm push notification received on CEO's phone.

---

## 6 — Emergency Compromise Protocol

If any secret is suspected to have been exposed (committed to git, appeared in Sentry breadcrumbs, logged to console):

1. **Rotate immediately** using the steps above for the affected secret. Do not wait.
2. **Check git history** for the exposed value:
   ```bash
   git log --all -S "partial-secret-fragment" --oneline
   ```
   If found: force-push to remove the commit and contact GitHub support to purge from caches.
3. **Search Sentry** breadcrumbs and log entries for the secret value → redact if found.
4. **Audit `app_audit_log`** for any unexpected API calls, logins, or IRN requests during the exposure window.
5. **Document** in an incident post-mortem per [incident-response runbook](incident-response.md).

---

## Rotation Audit Log

Every secret rotation is recorded in `app_audit_log` — log the secret **name** and rotation timestamp only; never log the secret value itself:

```sql
-- Synthetic example (app_admin role required for INSERT on audit log from admin path)
INSERT INTO app_audit_log
  (org_id, event_type, entity_type, entity_id,
   actor_user_id, actor_ip, before_json, after_json, created_at)
VALUES
  (1, 'secret_rotated', 'secret', 'AUTH_SECRET',
   'aditya@rapidcircuitry.com', '203.0.113.1',
   '{"rotated_at":"2025-05-09T04:00:00Z"}',
   '{"rotated_at":"2026-05-09T04:00:00Z"}',
   NOW());
```

Annual rotation reminders appear in [compliance-calendar runbook](compliance-calendar.md).
