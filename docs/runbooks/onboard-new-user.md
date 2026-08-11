# Runbook: Onboard New User

| Field | Value |
|---|---|
| **Owner** | Aditya Chilka (CEO / engineer) |
| **Last updated** | 2026-05-09 |
| **Links** | [ADR-004](../adrs/ADR-004-authjs-email-otp.md) · [ADR-009](../adrs/ADR-009-org-id-from-day-1.md) · [deploy-process](deploy-process.md) · [compliance-calendar](compliance-calendar.md) · [secret-rotation](secret-rotation.md) · [customer-portal-launch](customer-portal-launch.md) |

---

## Roles Reference

| Role | ERPNext role | app_* access | Who holds it |
|---|---|---|---|
| `app_admin` | System Manager | Full: all app_* tables including INSERT on app_audit_log | Aditya (CEO/engineer) only |
| `app_user` | Accounts Manager | SELECT on Frappe tables; ALL on app_* tables (no DELETE on app_audit_log) | Accountant |
| `app_sales` | Sales User | app_project, app_document_sequence (read); Sales Invoice create in ERPNext | Sales engineer (future) |
| `portal_viewer` | Customer (external) | Read-only: own invoices + delivery status via customer portal | Customer contacts (Phase 3+) |

RBAC is enforced at the Next.js Edge Middleware layer — the role is embedded in the Auth.js JWT at sign-in. ERPNext permissions are a second layer. Both must be configured for each new user.

---

## 1 — Accountant User

The accountant is the primary non-CEO user. They require full access to GST returns, vendor bills, bank reconciliation, and the compliance calendar.

### Step 1 — Create ERPNext User

1. ERPNext → Settings → Users → **New**.
2. Fill in:
   - **Email**: accountant's work email (e.g., `accounts@caropet.in`)
   - **First Name / Last Name**
   - **Role**: assign `Accounts Manager` (grants access to GL, Sales Invoice, Purchase Invoice, Payment Entry, GSTR reports)
3. Save. ERPNext sends a welcome email with a password-reset link.
4. Confirm the accountant can log into ERPNext directly and access the Accounts module.

### Step 2 — Create Next.js App User

1. Log into the production app as `app_admin` (Aditya).
2. Navigate to `/app/settings/users` → **Add User**.
3. Enter the same email address used in ERPNext.
4. Assign role: `app_user`.
5. Save — this writes a row to `app_user` table with `org_id = 1` and `role = app_user`.

### Step 3 — Verify Magic Link Login

1. On a separate device or incognito window, open the production URL.
2. Enter the accountant's email → click **Send Magic Link**.
3. Confirm email arrives (via Resend) within 60 seconds.
4. Click the link → confirm the accountant lands on the dashboard with `app_user` view (no Settings → Danger Zone, no admin-only tiles).
5. Confirm the accountant can view Sales Invoices, Vendor Bills, and GSTR reports.
6. Confirm the accountant **cannot** access `/app/settings/users` (admin-only route).

### Step 4 — Notify Accountant

Send the accountant:
- Production URL
- Their email (used for magic link login)
- A link to the [compliance-calendar runbook](compliance-calendar.md)
- Summary of monthly responsibilities: GSTR-1 by 11th, GSTR-3B by 20th, TDS deposit by 7th

---

## 2 — Sales Engineer User

Used when a sales engineer needs to create quotations and proformas but should not access financial data.

### Step 1 — ERPNext User

1. ERPNext → Settings → Users → **New**.
2. Role: `Sales User` (access to Quotation, Sales Order; no GL, no Payment Entry).
3. Save.

### Step 2 — Next.js App User

1. `/app/settings/users` → **Add User**.
2. Role: `app_sales`.
3. Save.

### Step 3 — Verify Access

1. Log in as the new sales user (incognito).
2. Confirm they can create a quotation and proforma invoice.
3. Confirm they **cannot** see the CEO dashboard tiles (cash position, ITC summary, pending approvals).
4. Confirm they **cannot** see Vendor Bills or bank reconciliation.

---

## 3 — Additional Admin User (Engineer)

Only Aditya holds `app_admin`. Adding a second admin is discouraged but allowed for continuity.

### Step 1 — ERPNext User

1. ERPNext → Settings → Users → **New**.
2. Role: `System Manager`.
3. Save.

### Step 2 — Next.js App User

1. `/app/settings/users` → **Add User**.
2. Role: `app_admin`.
3. Save.

### Step 3 — Brief the New Admin and Audit-Log the Grant

Brief them on [secret-rotation runbook](secret-rotation.md), [incident-response runbook](incident-response.md), and [deploy-process runbook](deploy-process.md).

Record the addition in `app_audit_log`:

```sql
INSERT INTO app_audit_log
  (org_id, event_type, entity_type, entity_id,
   actor_user_id, actor_ip, before_json, after_json, created_at)
VALUES
  (1, 'user_role_granted', 'user', 'engineer@caropet.in',
   'aditya@rapidcircuitry.com', '203.0.113.1',
   '{}',
   '{"role":"app_admin","granted_by":"aditya@rapidcircuitry.com"}',
   NOW());
```

---

## 4 — Customer Portal User (Phase 3+)

Customer portal users are external contacts who can view their own invoices and delivery status. This role is not active until Phase 3 of the development plan.

### Step 1 — Customer Contact in ERPNext

1. ERPNext → CRM → Contact → **New**.
2. Fill in contact name, email, and link to the Customer record.
3. The Contact email must match what the portal user will use to log in.

### Step 2 — Next.js App User

1. `/app/settings/users` → **Add User**.
2. Role: `portal_viewer`.
3. Link to ERPNext Customer ID (stored in `app_user.frappe_customer_id`).
4. Save.

### Step 3 — Verify Portal Access

1. Log in as portal user (incognito).
2. Confirm they land on `/portal` and can see only their own invoices.
3. Confirm they **cannot** navigate to `/app/*` routes (Edge Middleware blocks `portal_viewer` from all `/app/` paths).
4. Confirm invoice PDF download works (Vercel Blob signed URL).

See also: [customer-portal-launch runbook](customer-portal-launch.md).

---

## 5 — Offboarding a User

When a user leaves or their role changes:

1. ERPNext → Settings → Users → select user → **Disable** (do not delete — preserves transaction history).
2. Next.js app → `/app/settings/users` → select user → **Deactivate** (sets `active = false` in `app_user`; Auth.js rejects their sessions on next token refresh).
3. If the user had `app_admin` role and knew secrets, rotate affected secrets per [secret-rotation runbook](secret-rotation.md).
4. Log the offboarding in `app_audit_log`:

```sql
INSERT INTO app_audit_log
  (org_id, event_type, entity_type, entity_id,
   actor_user_id, actor_ip, before_json, after_json, created_at)
VALUES
  (1, 'user_deactivated', 'user', 'departed@example.com',
   'aditya@rapidcircuitry.com', '203.0.113.1',
   '{"active":true,"role":"app_user"}',
   '{"active":false,"deactivated_at":"2026-05-09T04:00:00Z"}',
   NOW());
```

---

## Checklist Summary

- [ ] ERPNext user created with correct role.
- [ ] Next.js app user created with correct role and `org_id = 1`.
- [ ] Magic link / OTP login verified from incognito window.
- [ ] Access boundaries verified (can see what they should; cannot see what they should not).
- [ ] User notified with URL, email, and relevant runbooks/responsibilities.
- [ ] If `app_admin` granted: audit log entry created.
