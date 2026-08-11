# Runbook: Customer Portal Launch

| Field | Value |
|---|---|
| **Owner** | Aditya Chilka (CEO / engineer) |
| **Last updated** | 2026-05-09 |
| **Links** | [ADR-007](../adrs/ADR-007-pwa-not-native.md) · [ADR-004](../adrs/ADR-004-authjs-email-otp.md) · [ADR-009](../adrs/ADR-009-org-id-from-day-1.md) · [onboard-new-user](onboard-new-user.md) · [deploy-process](deploy-process.md) · [incident-response](incident-response.md) |

---

## Overview

The customer portal (`/portal` routes) allows external customer contacts to:
- View and download their own tax invoices and proforma invoices as PDFs.
- Track delivery/project status linked to their Sales Orders in ERPNext.
- Receive push notifications (PWA) when a new invoice is issued to them.

The portal is a **Phase 3** feature. This runbook covers pre-launch checklist, go-live steps, and ongoing customer management. Do not open portal access to external users until all items in §1 are complete.

---

## 1 — Pre-Launch Checklist

Complete every item before enabling portal access for any customer:

### Security
- [ ] Edge Middleware confirms `portal_viewer` role is blocked from all `/app/*` routes. Verify by logging in as a `portal_viewer` user and attempting to navigate to `/app/dashboard` — confirm HTTP 403 redirect to `/portal`.
- [ ] `app_user` rows for portal users have `org_id = 1` and `frappe_customer_id` populated — confirm no cross-customer data leakage:
  ```sql
  -- Should return 0 rows (no portal user without a customer link)
  SELECT id, email FROM app_user
  WHERE role = 'portal_viewer' AND frappe_customer_id IS NULL AND org_id = 1;
  ```
- [ ] Vercel Blob PDF URLs are scoped to the customer's `frappe_customer_id` — confirm a `portal_viewer` for Customer A cannot download a PDF belonging to Customer B by testing with two portal accounts.
- [ ] Rate limiting on `/api/auth/signin` confirmed active (prevents OTP brute-force from external users).

### UX and Content
- [ ] `/portal` landing page reviewed — no internal financial data (ITC balances, cash position, vendor bills) visible.
- [ ] Invoice PDF shows Caropet letterhead, correct GSTIN (`36AAJCC4328F1ZR`), customer GSTIN, IRN QR code, and amount-in-words.
- [ ] "Download PDF" button tested on mobile Safari (iOS) and Chrome Android — PDF opens correctly.
- [ ] PWA install prompt tested: customer can add portal to home screen on iOS and Android.
- [ ] Push notification test: submit a test invoice for the customer → confirm push arrives on their device within 60 seconds (email fallback within 2 minutes if push fails).

### Legal
- [ ] Privacy policy and terms of use link visible on `/portal` login page.
- [ ] All portal queries filter by `frappe_customer_id = :customer_id` — no cross-customer rows returned.

### Operational
- [ ] At least one `portal_viewer` user successfully onboarded per [onboard-new-user runbook](onboard-new-user.md) §4 and verified in staging.
- [ ] Accountant briefed: portal users may email about invoice queries — direct to `accounts@caropet.in`.

---

## 2 — Go-Live Steps

Perform on a **Monday–Thursday** (no Friday launches per standing rule in [deploy-process runbook](deploy-process.md)).

### Step 1 — Enable Portal Feature Flag

The portal is gated by a feature flag in `app_company_config`:

```sql
-- Run as app_admin role
UPDATE app_company_config
SET value = 'true', updated_at = NOW(), updated_by = 'aditya@rapidcircuitry.com'
WHERE org_id = 1 AND key = 'portal_enabled';
```

If the row does not exist yet:

```sql
INSERT INTO app_company_config (org_id, key, value, updated_at, updated_by)
VALUES (1, 'portal_enabled', 'true', NOW(), 'aditya@rapidcircuitry.com');
```

### Step 2 — Deploy (if portal routes were previously behind flag)

If portal routes were returning 404, merge the portal feature branch to `main` and wait for Vercel production deployment. Verify: Vercel dashboard → Deployments → "Ready" status.

### Step 3 — Onboard First Customer Contact

Follow [onboard-new-user runbook](onboard-new-user.md) §4:
1. ERPNext Contact record created and linked to Customer.
2. `app_user` row created with `role = portal_viewer` and `frappe_customer_id` set.
3. Magic link login verified from incognito window.
4. Customer contact can see their own invoices; cannot see other customers' data.

### Step 4 — Send Portal Invitation Email

Send each new portal user a welcome email containing:
- Portal URL (production Vercel URL + `/portal`)
- Their login email address
- Instructions: "Click Sign In, enter your email, and click the magic link we send. You can add this page to your home screen for quick access."
- Support contact: `accounts@caropet.in`

### Step 5 — Audit Log Entry

```sql
INSERT INTO app_audit_log
  (org_id, event_type, entity_type, entity_id,
   actor_user_id, actor_ip, before_json, after_json, created_at)
VALUES
  (1, 'portal_enabled', 'feature_flag', 'portal_enabled',
   'aditya@rapidcircuitry.com', '203.0.113.1',
   '{"portal_enabled":"false"}',
   '{"portal_enabled":"true","enabled_at":"2026-05-09T04:00:00Z"}',
   NOW());
```

---

## 3 — Ongoing Customer Management

### Adding a New Customer Contact

Follow [onboard-new-user runbook](onboard-new-user.md) §4.

### Removing Portal Access

1. `/app/settings/users` → find the portal user → **Deactivate** (sets `active = false`; next login rejected).
2. Do not delete the `app_user` row — it is referenced by `app_audit_log` entries.
3. Log the deactivation:

```sql
INSERT INTO app_audit_log
  (org_id, event_type, entity_type, entity_id,
   actor_user_id, actor_ip, before_json, after_json, created_at)
VALUES
  (1, 'user_deactivated', 'user', 'contact@customer.example.com',
   'aditya@rapidcircuitry.com', '203.0.113.1',
   '{"active":true,"role":"portal_viewer"}',
   '{"active":false,"deactivated_at":"2026-05-09T04:00:00Z"}',
   NOW());
```

### Customer Reports a Missing Invoice

1. ERPNext → Sales Invoice → confirm the invoice is `Submitted` (not Draft).
2. Check `app_audit_log` for `invoice_submitted` event — `after_json` contains the Vercel Blob PDF URL.
3. If PDF returns 404, follow [backup-restore runbook](backup-restore.md) §2 to regenerate.
4. If invoice not in ERPNext at all, escalate to accountant.

### Customer Cannot Log In

1. Confirm email in `app_user` matches exactly what they enter (case-sensitive).
2. Confirm `active = true` in `app_user`.
3. Check Resend dashboard → Logs for delivery to that email.
4. Offer OTP fallback: 6-digit OTP appears on the sign-in page. See [ADR-004](../adrs/ADR-004-authjs-email-otp.md).
5. If OTP also fails, check Sentry for `auth.*` errors and follow [incident-response runbook](incident-response.md).

---

## 4 — Portal Monitoring

Monitor weekly after launch:

- Sentry → filter `url:/portal*` — confirm no unhandled errors.
- Vercel Analytics → `/portal` route — confirm p95 latency < 2 seconds.
- Resend dashboard → magic link delivery rate > 98%.
- `app_audit_log` rows with `event_type = 'portal_access_denied'` — investigate any spikes.

---

## Checklist Summary

- [ ] Pre-launch security checks complete (role isolation, cross-customer leakage test, rate limiting).
- [ ] UX verified on mobile Safari and Chrome Android.
- [ ] `portal_enabled` flag set to `true` in `app_company_config`.
- [ ] Production deployment confirmed "Ready" in Vercel.
- [ ] At least one customer contact onboarded and verified end-to-end.
- [ ] Portal invitation emails sent.
- [ ] Go-live audit log entry created.
- [ ] Accountant notified of portal launch and customer query escalation path.
