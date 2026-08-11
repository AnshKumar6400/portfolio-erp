# SPRINT_00 — Week 0: Scaffolding & Setup

| Field | Value |
|---|---|
| **Sprint** | 00 |
| **Duration** | 1 week (2026-05-09 → 2026-05-15) |
| **Theme** | Zero to deployable skeleton |
| **Daily budget** | ~2 hrs Aditya + AI agents on parallelizable tracks |
| **Links** | [ADR-001](../adrs/ADR-001-hybrid-erpnext-nextjs.md) · [ADR-002](../adrs/ADR-002-pnpm-workspace-no-turbo.md) · [ADR-009](../adrs/ADR-009-org-id-from-day-1.md) · [SPRINT_01](SPRINT_01.md) |

---

## Goals

By end of week 0, the following must be true:

- [ ] Monorepo scaffold committed: `apps/web`, `apps/pdf-svc`, `apps/erpnext-custom`, `packages/*` — all with stub `package.json`.
- [ ] `pnpm install` runs cleanly across all workspaces with zero errors.
- [ ] Frappe Cloud private bench signed up, ERPNext v15 installed, Caropet company seeded from `config/company.json`.
- [ ] `india_compliance` Frappe app installed on the bench and health-check passing.
- [ ] NIC IRP sandbox credentials obtained and stored in `.env.local` (not committed).
- [ ] Brand confirmed: PAN verified against PAN card; primary hex color locked.
- [ ] `apps/web` Next.js 15 skeleton deployed to Vercel (preview URL live, reads `company.json`, renders Caropet legal name).
- [ ] `apps/pdf-svc` FastAPI + WeasyPrint skeleton deployed to Render (returns a blank PDF on `POST /render`).
- [ ] All 12 ADRs written and in `docs/adrs/` (done — 2026-05-09).
- [ ] SPRINT_01 plan written and reviewed.

---

## Daily Task Breakdown

### Day 1 — Monday 2026-05-11

**Aditya (~30 min):**
- [ ] Verify PAN against physical PAN card; update `config/company.json` `legalEntity.pan` if needed.
- [ ] Confirm brand primary hex (currently `#C8102E`) — check against a design asset or brand guide; update `branding.primaryColor` in `company.json`.
- [ ] Sign up for Frappe Cloud at `frappecloud.com`; create private bench (2 vCPU / 4 GB plan); note bench URL.
- [ ] Register for NIC IRP sandbox: `einvoice1.gst.gov.in` → Sandbox → Register with GSTIN `36AAJCC4328F1ZR`. (Approval typically 1–3 business days.)

**AI agents (parallel tracks):**
- [ ] Scaffold `apps/web`: Next.js 15 App Router, TypeScript strict, Tailwind v4, shadcn/ui init, `@rapidcircuitry/company-config` wired to homepage.
- [ ] Scaffold `apps/pdf-svc`: FastAPI 0.111 + WeasyPrint + Jinja2; single `POST /render` endpoint returning a blank A4 PDF.
- [ ] Scaffold `apps/erpnext-custom`: `frappe new-app` skeleton with DocType stubs for `Project` and `BOM Version`.
- [ ] Create `packages/company-config`: reads `config/company.json`, exports typed `getCompanyConfig(orgId)` accessor; `org_id` required parameter per [ADR-009](../adrs/ADR-009-org-id-from-day-1.md).
- [ ] Create `packages/gst`: Zod schemas (`GstinSchema`, `HsnSacSchema`, `IrnSchema`, `PlaceOfSupplySchema`, `AmountSchema`, `TaxRateSchema`) per [ADR-008](../adrs/ADR-008-zod-at-boundaries.md).
- [ ] Write root `pnpm-workspace.yaml` and root `package.json` with `build`, `test`, `lint` workspace scripts.

### Day 2 — Tuesday 2026-05-12

**Aditya (~30 min):**
- [ ] Seed Caropet company in Frappe Cloud ERPNext: legal name, GSTIN, registered address, Kotak bank account — using `config/company.json` as the reference.
- [ ] Install `india_compliance` app on bench via Frappe Cloud dashboard → Apps → Install.
- [ ] Verify ERPNext: open Frappe Desk → GST Settings → confirm GSTIN `36AAJCC4328F1ZR` shown correctly.

**AI agents:**
- [ ] Enable TypeScript `"strict": true` in all workspace `tsconfig.json` files.
- [ ] Set up Biome (lint + format) with root `biome.json`; confirm `pnpm -r run lint` passes on scaffolded code.
- [ ] Write Alembic migration `001_init_app_schema.py`: create `app_org`, `app_audit_log`, `app_company_config` tables with `org_id` columns per [ADR-009](../adrs/ADR-009-org-id-from-day-1.md), [ADR-010](../adrs/ADR-010-append-only-audit-log.md), [ADR-011](../adrs/ADR-011-company-json-with-db-override.md).
- [ ] Seed `app_org` row: `id=1, slug='caropet'` in the migration seed script.
- [ ] Set up Vitest config at monorepo root; write first smoke test for `getCompanyConfig()` returning `legalEntity.name`.

### Day 3 — Wednesday 2026-05-13

**Aditya (~30 min):**
- [ ] Receive NIC IRP sandbox credentials (check registered email); store in Frappe Cloud environment variables and local `.env.local`.
- [ ] Test NIC sandbox: trigger a dummy IRN request from ERPNext `india_compliance` sandbox mode; confirm IRN returned.
- [ ] Connect `apps/web` repo to Vercel; set environment variables (`DATABASE_URL`, `AUTH_SECRET`, `RESEND_API_KEY`); trigger first deploy.

**AI agents:**
- [ ] Configure Auth.js v5 in `apps/web`: Resend email provider, magic link + 6-digit OTP fallback, JWT session with `org_id` and `role` claims per [ADR-004](../adrs/ADR-004-authjs-email-otp.md).
- [ ] Implement Edge Middleware: protect all routes under `/app/*`; public routes: `/`, `/auth/*`, `/health`.
- [ ] Deploy `apps/pdf-svc` to Render: configure build command (`pip install -r requirements.txt`), start command (`uvicorn main:app`), health check at `/health`.

### Day 4 — Thursday 2026-05-14

**Aditya (~30 min):**
- [ ] Test magic link login on Vercel preview URL with `aditya@rapidcircuitry.com` — confirm email arrives, link works, session shows CEO role.
- [ ] Test Render pdf-svc: `curl -X POST https://<render-url>/render -H 'Content-Type: application/json' -d '{}'` → confirm `200 application/pdf`.
- [ ] Review the 3 letterhead mockups AI generates today; note preferred variant.

**AI agents:**
- [ ] Generate 3 letterhead HTML/CSS mockups in `docs/letterhead-mockups/`: Minimal, Premium, Modern Startup — using `config/company.json` data (logo path, RAPID CIRCUITRY wordmark, address, GSTIN, CIN, primary color `#C8102E`).
- [ ] Wire `packages/company-config` into `apps/pdf-svc` Jinja2 context: letterhead renders company name, address, GSTIN from config.
- [ ] Write integration test: `pdf-svc` `POST /render` with a minimal invoice payload → assert response is a valid PDF (non-empty bytes, `%PDF` magic header).

### Day 5 — Friday 2026-05-15 (Self-Demo Day)

**Aditya (~60 min):**
- [ ] Select letterhead variant; record choice in `docs/letterhead-mockups/SELECTED.md`.
- [ ] Run `pnpm -r run test` — all tests green.
- [ ] Run `pnpm -r run lint` — zero errors.
- [ ] Confirm Vercel preview URL: Caropet legal name + GSTIN + address visible (from `company.json`).
- [ ] Confirm Render pdf-svc: returns a PDF.
- [ ] Confirm Frappe Cloud ERPNext: Caropet company seeded, `india_compliance` installed.
- [ ] Confirm Auth.js magic link works on the preview URL.
- [ ] Record 5-min Loom of the above; save path to `docs/demos/sprint-00.md`.
- [ ] Mark Definition of Done checklist below and write any blockers.

---

## Definition of Done

- [ ] `pnpm install` — clean, zero errors across all workspaces.
- [ ] `pnpm -r run build` — all packages build without TypeScript errors (strict mode).
- [ ] `pnpm -r run test` — all tests pass.
- [ ] `pnpm -r run lint` — zero Biome errors.
- [ ] Vercel preview URL live: Caropet legal name + GSTIN rendered from `company.json`.
- [ ] Render pdf-svc live: `POST /render` returns `200 application/pdf`.
- [ ] Frappe Cloud bench live: ERPNext v15, Caropet company seeded, `india_compliance` installed.
- [ ] NIC IRP sandbox credentials stored in env (not committed to git).
- [ ] Auth.js magic link flow verified end-to-end on Vercel preview.
- [ ] Brand confirmed: PAN verified, primary hex locked in `company.json`.
- [ ] Letterhead variant selected and recorded.
- [ ] All 12 ADRs in `docs/adrs/` (done 2026-05-09).
- [ ] `docs/sprints/SPRINT_01.md` written.
- [ ] Loom demo recorded.

---

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| NIC IRP sandbox registration takes 3–5 business days | Medium | Register Day 1; sandbox testing moves to SPRINT_01 if delayed |
| Frappe Cloud signup blocked by payment method | Low | Frappe Cloud accepts UPI and cards; have Kotak card ready |
| WeasyPrint system library install fails on Render | Low | Use Render's official `weasyprint` Docker image or buildpack |
| Auth.js v5 Resend adapter unstable | Low | Auth.js v5 stable as of 2025; test Day 3; fallback: use nodemailer SMTP |

---

## Blockers

_None at sprint start. Update here if any arise during the week._

---

## Next Sprint

[SPRINT_01](SPRINT_01.md) — Company settings UI + customer/vendor/item masters + first letterhead PDF render.
