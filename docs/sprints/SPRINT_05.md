# SPRINT_05 — Weeks 9–10: PWA Shell + Web Push + CEO Dashboard + UAT + Production Cutover

| Field | Value |
|---|---|
| **Sprint** | 05 |
| **Duration** | 2 weeks (2026-07-13 → 2026-07-24) |
| **Theme** | PWA approvals, CEO dashboard tiles, UAT with accountant, production cutover |
| **Daily budget** | ~2 hrs Aditya + AI agents |
| **Prev sprint** | [SPRINT_04](SPRINT_04.md) |
| **Next sprint** | Phase 2 — Project Tracking (see [development-plan.md §5](../development-plan.md)) |
| **Key ADRs** | [ADR-007](../adrs/ADR-007-pwa-not-native.md) · [ADR-004](../adrs/ADR-004-authjs-email-otp.md) · [ADR-010](../adrs/ADR-010-append-only-audit-log.md) |

---

## Goals

By end of week 10:

- [ ] PWA shell: `apps/web` installable as a PWA on iOS Safari (Add to Home Screen) and Android Chrome; Web App Manifest configured with Caropet branding.
- [ ] Web Push (VAPID): CEO subscribes to push notifications after installing PWA; service worker handles notification display and tap-to-approve routing.
- [ ] Approval queue: PO > ₹50,000 approval via push notification → tap → inline approve/reject on mobile-optimised screen; email magic-link fallback if push not delivered within 2 minutes.
- [ ] CEO dashboard tiles: cash position, MTD revenue, ageing receivables (30/60/90+), ageing payables, pending approvals, GST liability accrual, IRP status.
- [ ] UAT: Aditya + accountant run through the full financial cycle on staging for 3 real invoices and 2 real POs.
- [ ] Production cutover: first real invoice `RC/2026-27/0001` issued from the new system; parallel spreadsheet run for 2 additional weeks.
- [ ] No production deploy on Fridays (standing rule per development-plan.md §12).

---

## User Stories

### US-20 — PWA Installation + Web Push Subscription

**As the CEO**, I want to install the app on my iPhone home screen and receive push notifications for approvals so I can act without opening a browser tab.

**Acceptance criteria:**
- `apps/web` has valid `manifest.json`: name "RAPID CIRCUITRY", short name "RC Finance", icons 192×192 and 512×512 (Caropet logo from Vercel Blob), `display: standalone`, `theme_color: #C8102E`.
- Service worker at `/sw.js` handles `push` and `notificationclick` events.
- On iOS Safari: Add to Home Screen → app launches in standalone mode (no browser chrome visible).
- `/app/settings/notifications` page: "Enable Push Notifications" button → `Notification.requestPermission()` → on grant, VAPID subscription created → stored in `app_notification` table.

  `app_notification` schema: `(org_id BIGINT, user_id VARCHAR, channel VARCHAR DEFAULT 'push', endpoint VARCHAR, p256dh VARCHAR, auth VARCHAR, created_at TIMESTAMPTZ)`.

- VAPID public key served from `NEXT_PUBLIC_VAPID_PUBLIC_KEY` env var; private key server-side only, never in client bundle.
- If push permission denied: show step-by-step instructions for iOS Settings → Safari → [site] → Notifications.

### US-21 — Push-Based Approval Flow

**As the CEO**, I want to receive a push notification for each approval item and approve or reject it with one tap so I do not need to navigate to a dashboard.

**Acceptance criteria:**
- Approval trigger events: PO > ₹50,000 submitted; vendor invoice > ₹2,00,000 submitted; outbound payment > ₹1,00,000 initiated; customer credit limit override requested.
- Push payload: `{ title: "Approval Required", body: "{doc_type} — {vendor_name} — ₹{amount}", data: { approvalId, entityType, entityId, url: "/app/approvals/{id}" } }`.
- Service worker `notificationclick`: close notification; open PWA to `/app/approvals/<id>`.
- Approval screen `/app/approvals/<id>`: mobile-optimised card showing entity summary, amount, requester; Approve and Reject buttons; optional comment field.
- On decision: `app_approval` row updated (`decision`, `decided_at`, `actor_user_id`, `actor_ip`); `app_audit_log` event `approval_decision` written with before/after.
- Email fallback: if push not delivered within 2 minutes, send Resend email with inline approve/reject URLs (Auth.js single-use signed token, 30-min expiry).

### US-22 — CEO Dashboard Tiles

**As the CEO**, I want a dashboard that gives me instant visibility into cash, revenue, and risk without asking the accountant.

**Acceptance criteria:**
- Dashboard at `/app/dashboard` — default landing page for `role = ceo`.
- Seven tiles:

  | Tile | Source | Refresh cadence |
  |---|---|---|
  | Cash position | Last `app_bank_transaction` balance + date | On each Kotak CSV import |
  | MTD revenue | ERPNext `tabSales Invoice` sum, current month | Daily 06:00 IST |
  | Ageing receivables | ERPNext ledger: 0–30, 31–60, 61–90, 90+ day buckets | Daily 06:00 IST |
  | Ageing payables | ERPNext ledger: same buckets; MSME vendors flagged red | Daily 06:00 IST |
  | Pending approvals | `app_approval WHERE decision IS NULL` count | Real-time (30 s polling) |
  | GST liability | Sum CGST+SGST+IGST on submitted invoices not yet in GSTR-3B | Daily 06:00 IST |
  | IRP status | NIC IRP health ping result | Every 5 min |

- Each tile links to its respective detail page.
- Fully mobile responsive; tiles stack vertically on phone screen.

### US-23 — UAT + Production Cutover

**As Aditya**, I want to validate the system with my accountant and issue the first real invoice from it so Phase 1 is complete.

**Acceptance criteria:**
- UAT checklist (all items verified by Aditya + accountant on staging):
  - [ ] Accountant logs in via magic link on their device.
  - [ ] Accountant creates a customer, vendor, and item.
  - [ ] Full sales cycle: Quotation → Proforma → Tax Invoice → PDF download → email to customer.
  - [ ] Full purchase cycle: PO → push approval → GRN → Vendor Bill → GSTR-2B check → Payment.
  - [ ] Kotak CSV import → cash tile updates correctly.
  - [ ] CEO receives push approval on phone → approves → PO status updates.
  - [ ] Audit log: all actions visible, immutable, correctly attributed.
- Production deploy checklist per [deploy-process runbook](../runbooks/deploy-process.md):
  - [ ] `NIC_IRP_SANDBOX=false` set in Vercel production env.
  - [ ] All secrets rotated to production values per [secret-rotation runbook](../runbooks/secret-rotation.md).
  - [ ] Vercel branch protection: `main` deployable only via PR.
  - [ ] Sentry production project configured; error budget baseline set.
  - [ ] Frappe Cloud production bench in production mode; GSTIN verified.
  - [ ] Backup verified: Frappe Cloud daily backup confirmed running.
- First real invoice `RC/2026-27/0001` issued Thursday 2026-07-23 (not Friday — no Friday deploys).
- Parallel spreadsheet run continues for 2 weeks; accountant confirms totals match.

---

## Per-Day Breakdown

### Week 9

| Day | Date | Aditya (~30 min) | AI agents |
|---|---|---|---|
| Mon | 2026-07-13 | Install PWA on iPhone via Safari; verify standalone mode; grant push permission | Generate VAPID key pair; `manifest.json` + service worker; push subscription Route Handler; `app_notification` table migration |
| Tue | 2026-07-14 | Trigger test PO approval; verify push notification arrives on phone; tap to approve | Push send on PO > ₹50k; service worker `notificationclick`; approval screen at `/app/approvals/<id>` |
| Wed | 2026-07-15 | Test email fallback: disable push permission; submit PO; verify fallback email within 2 min | Email magic-link fallback (Resend + Auth.js signed token); 2-minute delivery check via background job |
| Thu | 2026-07-16 | Review CEO dashboard with real data from SPRINT_01–04; note inaccuracies | Build all 7 dashboard tiles; Server Component data fetching + 30 s TanStack Query polling for real-time tiles |
| Fri | 2026-07-17 | Full dashboard walkthrough on phone; check all tiles render correctly | Fix mobile layout issues; Playwright E2E: push notification → tap → approve → `app_approval` updated |

### Week 10

| Day | Date | Aditya (~30 min) | AI agents |
|---|---|---|---|
| Mon | 2026-07-20 | UAT session 1 with accountant: login, masters, quotation flow | Bug fixes from UAT session 1 |
| Tue | 2026-07-21 | UAT session 2: PO approval via push, GRN, vendor bill, payment | Bug fixes from UAT session 2 |
| Wed | 2026-07-22 | UAT session 3: bank import, GSTR-2B reco, audit log review | Bug fixes from UAT session 3; production deploy checklist — secrets rotation |
| Thu | 2026-07-23 | Execute production deploy checklist; issue first real invoice `RC/2026-27/0001`; verify IRN from NIC production | Final CI run; Sentry production config; Frappe Cloud production mode |
| Fri | 2026-07-24 | Phase 1 complete: record Loom of first real invoice; share with accountant | No new features — bug fixes only |

---

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| iOS version < 16.4 on Aditya's iPhone (no PWA push) | Low | High | Verify iOS version before sprint start; update if needed |
| VAPID private key accidentally committed to git | Low | Critical | Key in env only; pre-commit hook scans for key patterns; `.env.local` and `company.json` in `.gitignore` |
| UAT uncovers a data model issue requiring a migration | Medium | High | UAT on Vercel preview + Frappe Cloud staging bench; migration applied before production cutover on Thu |
| First real IRN rejected by NIC production (wrong HSN/tax) | Medium | High | Test all item types against NIC sandbox in SPRINT_03; production test with a ₹1 test invoice before `RC/2026-27/0001` |
| Accountant unfamiliar with magic link on first login | Low | Low | Onboarding per [onboard-new-user runbook](../runbooks/onboard-new-user.md); 5-min Loom for accountant |
| Production deploy attempted on Friday | Low | High | Standing rule: production cutover is Thursday 2026-07-23; Friday is first-invoice day with no new deploy |

---

## Demo Script — Friday 2026-07-24

1. Open Caropet PWA on iPhone home screen → show standalone mode, RAPID CIRCUITRY branding, red theme.
2. CEO dashboard: show all 7 tiles with live data — cash position, MTD revenue, ageing buckets, 0 pending approvals (all cleared), GST liability ₹X, IRP: OK.
3. In another browser tab, create PO > ₹50,000 → within seconds, push notification appears on phone → tap → approval screen opens in PWA → Approve → dashboard pending count remains 0.
4. Show `app_audit_log` entry for `approval_decision` in audit log viewer.
5. Navigate to `/app/sales/invoices` → show `RC/2026-27/0001` submitted yesterday → open PDF → IRN and signed QR visible in footer → scan QR → NIC verification page opens.
6. Show ERPNext General Ledger for `RC/2026-27/0001` — double-entry journal correct.
7. Announce Phase 1 complete. Phase 2 (project tracking) begins next sprint.
8. Record Loom; paste link in `docs/demos/sprint-05.md`.
