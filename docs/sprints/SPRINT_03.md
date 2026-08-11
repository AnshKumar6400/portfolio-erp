# SPRINT_03 — Weeks 5–6: E-Invoice IRN Integration + Audit Log

| Field | Value |
|---|---|
| **Sprint** | 03 |
| **Duration** | 2 weeks (2026-06-15 → 2026-06-26) |
| **Theme** | NIC IRP IRN integration (sandbox → prod toggle) + append-only audit log fully wired |
| **Daily budget** | ~2 hrs Aditya + AI agents |
| **Prev sprint** | [SPRINT_02](SPRINT_02.md) |
| **Next sprint** | [SPRINT_04](SPRINT_04.md) |
| **Key ADRs** | [ADR-005](../adrs/ADR-005-nic-irp-only.md) · [ADR-010](../adrs/ADR-010-append-only-audit-log.md) · [ADR-008](../adrs/ADR-008-zod-at-boundaries.md) |

---

## Goals

By end of week 6:

- [ ] NIC IRP sandbox: submit a real test B2B tax invoice to NIC sandbox; receive IRN + signed QR code; embed both in the regenerated PDF.
- [ ] Production toggle: `eInvoiceApplicable` flag in Settings UI → GST section controls IRN generation. Default `false`. Flipping `true` is irreversible in UI; requires CEO to type "ENABLE" in confirmation modal.
- [ ] IRN retry queue: failed IRP calls queued in Upstash Redis + BullMQ with exponential backoff (30 s → 2 min → 10 min → 1 hr); accountant dashboard shows pending IRN queue.
- [ ] Draft hold: invoices with `irn_pending = true` cannot be emailed; PDF is watermarked "DRAFT — IRN Pending".
- [ ] Append-only `app_audit_log` fully wired for all financial document events; DB role enforces no UPDATE/DELETE.
- [ ] Audit log viewer at `/app/audit-log` for CEO and accountant roles.

---

## User Stories

### US-10 — NIC IRP IRN Generation (Sandbox)

**As the system**, on submission of a B2B tax invoice, I must obtain an IRN and signed QR from NIC IRP and embed them in the PDF before the invoice is sent.

**Acceptance criteria:**
- On `Sales Invoice` submit (ERPNext webhook → Next.js Route Handler), check `eInvoiceApplicable` from `getCompanyConfig()`.
- If `true`: call NIC IRP `GenerateIRN` via `india_compliance` Frappe integration.
- IRP JSON response validated by Zod `IrpResponseSchema` per [ADR-008](../adrs/ADR-008-zod-at-boundaries.md); unknown fields trigger Sentry alert.
- On success: store `irn`, `ack_no`, `ack_dt`, `signed_qr_code` in `app_audit_log` + ERPNext invoice custom fields.
- On failure: set `irn_pending = true` on the invoice record; enqueue retry in `irn-retry` BullMQ queue; do NOT block invoice submit.
- Sandbox mode: NIC IRP sandbox endpoint active when `NIC_IRP_SANDBOX=true` env var set.
- PDF regenerated after IRN received: signed QR code embedded as image in footer; IRN number printed below QR.
- If `eInvoiceApplicable = false`: skip IRN call entirely; invoice PDF has standard footer with no IRN/QR section.

### US-11 — Production E-Invoice Toggle

**As the CEO**, I want to control when e-invoicing becomes active so I can flip it on when Caropet crosses the AATO threshold without a code deploy.

**Acceptance criteria:**
- `eInvoiceApplicable` toggle shown in Settings UI → GST section (CEO role only).
- Toggling `false` → `true`: confirmation modal requiring typed "ENABLE" to confirm. Cannot be dismissed by clicking outside.
- Toggling `true` → `false`: blocked in UI; tooltip reads "E-invoicing cannot be disabled once active under GST regulation. Contact your CA."
- Change written to `app_company_config` + logged in `app_audit_log` with before/after.
- Production vs sandbox: controlled by `NIC_IRP_SANDBOX` env var — `true` on preview/staging, `false` on production Vercel deployment only.

### US-12 — IRN Retry Queue + Pending Dashboard

**As the accountant**, I want visibility into invoices waiting for an IRN so I know which ones are blocked from being sent.

**Acceptance criteria:**
- BullMQ queue `irn-retry` on Upstash Redis with backoff: 30 s → 2 min → 10 min → 1 hr; Sentry error alert after 4th failure.
- Accountant dashboard section "Pending IRN": lists invoices with `irn_pending = true` — columns: invoice number, customer name, amount, submitted at, retry count, next retry at.
- "Retry Now" button triggers immediate retry outside the backoff schedule.
- NIC IRP health ping every 5 minutes (background job); CEO dashboard shows "IRP: OK" (green) or "IRP: Unavailable" (red banner).
- On successful retry: `irn_pending` cleared; PDF regenerated; customer email sent automatically.

### US-13 — Append-Only Audit Log Fully Wired

**As the system and compliance officer**, every financial document state transition must be immutably recorded with before/after state.

**Acceptance criteria:**
- `app_audit_log` table per [ADR-010](../adrs/ADR-010-append-only-audit-log.md): `(id, org_id, event_type, entity_type, entity_id, actor_user_id, actor_ip, before_json, after_json, created_at TIMESTAMPTZ)`.
- `app_user` Postgres role: INSERT + SELECT only on `app_audit_log`; no UPDATE or DELETE.
- Events logged: `invoice_created`, `invoice_submitted`, `invoice_cancelled`, `irn_requested`, `irn_received`, `irn_failed`, `quotation_sent`, `proforma_sent`, `settings_changed`.
- Integration test: `UPDATE app_audit_log SET event_type='tampered'` with `app_user` credentials → assert Postgres permission denied error.
- Audit log viewer at `/app/audit-log` (CEO + accountant roles): filter by entity type, entity ID, actor, date range. Paginated, read-only.

---

## Per-Day Breakdown

### Week 5

| Day | Date | Aditya (~30 min) | AI agents |
|---|---|---|---|
| Mon | 2026-06-15 | Verify NIC IRP sandbox credentials loaded in Vercel + Frappe Cloud env | Implement `GenerateIRN` call via `india_compliance` Frappe API; define Zod `IrpResponseSchema` |
| Tue | 2026-06-16 | Submit a real-data test invoice to NIC sandbox; confirm IRN returned in response | Parse IRN + signed QR; store in ERPNext custom fields + `app_audit_log`; set `irn_pending = false` |
| Wed | 2026-06-17 | Review PDF with IRN + QR embedded; scan QR with phone | Regenerate PDF post-IRN: embed signed QR image in footer area; print IRN number below |
| Thu | 2026-06-18 | Test failure path: break sandbox credentials; confirm invoice enters pending queue | Implement `irn-retry` BullMQ queue on Upstash Redis; exponential backoff; Sentry alert on 4th failure |
| Fri | 2026-06-19 | Test "Retry Now" button; confirm IRP health banner on CEO dashboard | Build pending IRN dashboard section; NIC IRP health ping; CEO dashboard banner |

### Week 6

| Day | Date | Aditya (~30 min) | AI agents |
|---|---|---|---|
| Mon | 2026-06-22 | Test `eInvoiceApplicable` toggle; attempt reverse toggle; confirm blocked | Implement toggle in Settings UI; confirmation modal ("ENABLE" typed); block reverse; log change |
| Tue | 2026-06-23 | Attempt `UPDATE app_audit_log` via psql with `app_user`; confirm permission error | Wire all US-13 event types to audit log; DB role permission integration test; audit log viewer UI |
| Wed | 2026-06-24 | — | Vitest: Zod IRP response parsing (valid, malformed, missing fields); retry queue logic; backoff timing |
| Thu | 2026-06-25 | — | Playwright E2E: submit invoice → IRN received → PDF regen → email sent; simulate failure → pending queue → retry → success |
| Fri | 2026-06-26 | Self-demo (see script); record Loom; `docs/demos/sprint-03.md` | Fix demo-blocking bugs |

---

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| NIC IRP sandbox unreliable / down during development | Medium | Medium | Build retry queue first (Thu Week 5) before depending on sandbox availability for testing |
| IRP response schema changes without notice | Low | Medium | `IrpResponseSchema.strict()` mode alerts on unknown fields via Sentry; fix schema and redeploy |
| `eInvoiceApplicable` accidentally flipped true in production | Low | High | "ENABLE" typed confirmation + audit log records actor + timestamp; CEO-only role enforced at Edge Middleware |
| BullMQ workers incompatible with Vercel Edge Runtime | Low | Medium | BullMQ workers run in Next.js Route Handlers with Node.js runtime flag (`export const runtime = 'nodejs'`), not Edge |
| HSN/SAC + tax rate mismatch rejected by NIC IRP | Medium | High | Test all 5 Caropet item types against sandbox before flipping production toggle; fix item master if NIC rejects any |
| Signed QR image corrupted in PDF when base64-decoded | Low | Low | Integration test: decode QR from generated PDF; verify it scans to the correct NIC verification URL |

---

## Demo Script — Friday 2026-06-26

1. Settings UI → GST → confirm `eInvoiceApplicable = true` (sandbox). Show `NIC_IRP_SANDBOX=true` in Vercel env panel.
2. Create a new B2B tax invoice for a customer with a real GSTIN → Submit.
3. Show Logtail / Vercel log tail: NIC IRP `GenerateIRN` API call → IRN received in response.
4. Open downloaded PDF → IRN number visible in footer → scan signed QR with phone → confirm NIC verification URL opens.
5. Simulate IRP failure: temporarily rotate to wrong NIC credentials in env → submit another invoice → show "Pending IRN" dashboard entry with retry countdown.
6. Restore correct credentials → "Retry Now" → show IRN received → PDF regenerated → confirm customer email dispatched.
7. Open `/app/audit-log` → filter by invoice entity ID → show events: `invoice_created`, `invoice_submitted`, `irn_requested`, `irn_received`.
8. In psql terminal: `SET ROLE app_user; UPDATE app_audit_log SET event_type='tampered' WHERE id=1;` → show `ERROR: permission denied for table app_audit_log`.
9. Record Loom; paste link in `docs/demos/sprint-03.md`.
