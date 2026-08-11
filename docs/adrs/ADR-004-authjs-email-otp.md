# ADR-004 — Auth.js v5 with Email Magic Link + OTP Fallback

| Field | Value |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-05-09 |
| **Deciders** | Aditya Chilka (CEO) |
| **Links** | [development-plan.md §6](../development-plan.md) · [SPRINT_01](../sprints/SPRINT_01.md) · [onboard-new-user runbook](../runbooks/onboard-new-user.md) · [ADR-009](ADR-009-org-id-from-day-1.md) |

---

## Context

The system serves four user classes:

| Class | Examples | Tech comfort | Auth expectation |
|---|---|---|---|
| CEO | Aditya | High | Fast; mobile-friendly |
| Accountant / PM | CA, project manager | Medium | Reliable; no password resets |
| Engineer / Sales | Internal staff | Medium-high | Simple |
| Portal (Phase 3) | External clients, vendors | Low | Zero friction; no password to forget |

Password-based auth was ruled out: password resets cause support overhead, and the internal team is small enough that a magic-link flow is practical. The system does not need social login (Google/GitHub) because it is an internal B2B tool — user emails are `@rapidcircuitry.com` or known vendor/client addresses invited by the CEO.

---

## Decision

Use **Auth.js v5** (NextAuth) with:
- **Primary**: email magic link via Resend transport.
- **Fallback**: 6-digit OTP sent to the same email address, valid for 10 minutes, for users on mobile where magic-link clicks are intercepted by email client in-app browsers.
- **Session**: JWT-based (Edge-compatible), 30-day sliding expiry for CEO; 8-hour expiry for accountant/engineer/sales roles.
- **RBAC**: roles stored in the JWT (`role: ceo | accountant | engineer | sales | portal`); enforced at Edge Middleware level before any Route Handler or Server Action.

---

## Rationale

**Auth.js v5 over alternatives:**
- Edge-compatible — runs in Vercel Edge Middleware for route-level gating without cold starts; a database session lookup per request would add 40–80 ms latency on every page.
- Supports custom `signIn` callbacks to inject `org_id` and `role` from the app database into the JWT — required by [ADR-009](ADR-009-org-id-from-day-1.md).
- No vendor lock-in: MIT license, standard JWTs, Resend adapter is a thin wrapper we own.
- Auth.js v5 `auth()` helper works identically in Server Components, Route Handlers, and Middleware — one API surface across the stack.

**Magic link primary:**
- No password storage means no password-hash compromise surface area.
- Accountant and portal users (Phase 3) do not have to remember credentials; they click a link in their email.
- Magic links are a familiar pattern (Notion, Linear, Slack all use them); no onboarding training needed.

**OTP fallback:**
- On mobile, email clients (Gmail iOS, Outlook Android) open magic links in an in-app browser that does not share session cookies with Safari or Chrome. The user ends up logged in inside Gmail's browser, then confused when the main app tab shows them as unauthenticated.
- A 6-digit OTP displayed in the email body bypasses this: the user reads the code and types it into the already-open mobile browser. This is the pattern used by Airbnb and Stripe for mobile magic auth.
- OTP is generated with `crypto.randomInt` (Node built-in), stored hashed (SHA-256) in Postgres with a 10-minute TTL, single-use (deleted on consumption).

**No TOTP/authenticator app:**
- TOTP (Google Authenticator) adds friction and a lost-device recovery flow. The system handles financial records but not payment initiation — risk profile does not justify TOTP burden for an internal team of 4–6 people.
- CEO approvals happen via the PWA; the Web Push notification is delivered only to a verified VAPID-subscribed device, which is a possession second factor in practice.

---

## Consequences

**Positive**
- No password storage; no password reset flows; no credential-reuse risk.
- Edge Middleware RBAC: unauthorized requests are rejected before reaching any Server Component or API route — zero server compute wasted on auth failures.
- `org_id` injected into every session from day 1 per [ADR-009](ADR-009-org-id-from-day-1.md).
- OTP fallback eliminates mobile deep-link confusion entirely.

**Negative / Risks**
- Users without email access cannot log in — mitigated by confirming email reliability during onboarding ([onboard-new-user runbook](../runbooks/onboard-new-user.md)).
- Resend deliverability issues would lock all users out; mitigated by configuring a secondary SMTP transport in Auth.js as fallback and monitoring Resend webhook delivery events.
- Stale JWT roles: a CEO on a 30-day session could hold an outdated `role` if role changes mid-session. Mitigated by a database-backed session invalidation table checked at middleware (adds one DB read, ~5 ms, only on role-sensitive routes).

---

## Alternatives Considered

| Option | Why rejected |
|---|---|
| Clerk | Vendor lock-in; $25+/mo at scale; session model incompatible with Edge Middleware custom JWT logic |
| Supabase Auth | Requires Supabase Postgres; we are on Frappe-managed Postgres; mixing two auth DB sources is operationally messy |
| Password + bcrypt | Password resets; credential stuffing surface; unnecessary for an internal team |
| Firebase Auth | Google lock-in; no Edge-native session; requires Firebase SDK in every component |
| Passkeys (WebAuthn) | Not yet reliable across all iOS Safari + Android Chrome versions needed for low-tech portal users; good Phase 4 addition once browser support matures |
