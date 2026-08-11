# Open-Source Module Recommendations — Caropet × RAPID CIRCUITRY ERP

**Prepared:** 2026-06-20 · **Scope:** Deep codebase analysis (6 parallel audits) + OSS landscape research.
**Status:** PROPOSAL ONLY — nothing integrated yet. Mark the items you want and I'll wire them in.

---

## 1. What this codebase is (recap)

A **single-tenant (multi-tenant-ready) internal ERP SaaS** for **Caropet Technologies Pvt Ltd / RAPID CIRCUITRY**, an Indian electronics company with three revenue lines: **PCB design, EMS (manufacturing), and IoT consulting**. Indian **GST/TDS/MSME/e-invoice compliance is the core differentiator**.

**Stack:** pnpm monorepo · Next.js 16 / React 19 (Vercel `bom1`) · Drizzle ORM / PostgreSQL (Supabase) · Auth.js v5 (JWT, magic-link + OTP) · `@rapidcircuitry/gst` (in-house GST engine) · `@react-pdf/renderer` PDFs · Razorpay payments · web-push PWA. **Architecture (ADR-001):** ERPNext v15 on Frappe Cloud is meant to be the *headless accounting/compliance engine* (`tab*` tables); Next.js owns the UI + `app_*` tables; the two share one Postgres and talk over an HMAC webhook bridge.

### Current state at a glance

| Area | Reality |
|---|---|
| ✅ Solid | Sales lifecycle (quote→proforma→invoice), customer Razorpay payment portal (OTP + idempotent verify), POs + vendor bills + TDS, masters/items, inventory ledger + vendor-PDF import, deliveries, GST **billing core** (`gstin/pos/tax-calc/invoice-numbering/amount-in-words` — correct & tested), auth |
| 🟡 Stubbed / partial | Frappe ERP sync (enqueue-only, **no worker**), bank reconciliation (**import only, no matching**), e-invoice IRN (runs in **mock mode**), GSTR-2B (**not built**), dashboard tiles (cash=0, payables/WIP mislabeled), `company-config` DB/hybrid sourcing (**unimplemented**), Sentry (**installed, never initialized**) |
| 🔴 Broken / phantom | **Frappe webhook bridge** (path + header mismatch + empty dispatcher → events go nowhere), README-claimed `pdf-svc` / `@rapidcircuitry/webhooks` / `pdf-templates` packages **don't exist**, erpnext `tasks/` scheduler package **missing** |
| ⚠️ Risk / cleanup | **Live secrets committed** in `.env.production` & `apps/web/.env.server`; **no CI/CD at all**; TanStack Query + Zustand are **dead deps**; **3 overlapping LLM integrations** (web-llm/Groq/HF); GST compliance-filing modules (`e-way`/`tds`/`msme`/`e-invoice transport`) have real legal gaps; `ui`↔`gst` code duplication with float-vs-banker's-rounding divergence |

> **Key strategic insight:** Most of the hardest "missing" features — **double-entry GL, GST returns, e-invoice/e-way transport, GSTR-2B reconciliation, bank reconciliation** — are *already solved* by **open-source ERPNext + the india_compliance app**, which is the entire premise of ADR-001. The highest-leverage move is to **finish wiring the ERPNext bridge** rather than re-implement compliance in `@rapidcircuitry/gst`. That reframes a lot of the recommendations below.

---

## 2. Recommendation tiers

Each item: what it fixes · the module(s) · license · effort · my call. **Effort** = S (hours) / M (a day or two) / L (multi-day).

---

### TIER 0 — Leverage what you already chose (open-source ERPNext stack)

| # | Gap it fills | Module | License | Effort | My call |
|---|---|---|---|---|---|
| 0.1 | E-invoice IRN transport, **e-way bill generation**, **GSTR-1/2B/3B returns**, GSTR-2B/ITC reconciliation, real-time GSTIN verification | **`india_compliance`** (Frappe/ERPNext app, Resilient Tech) — free & open source | GPL-3.0 | M–L | **Strongly recommended.** You already run ERPNext; this is the canonical Indian-GST engine. Deploy it instead of hand-building e-way/GSTR/IMS. |
| 0.2 | Double-entry ledger, trial balance, P&L, bank reconciliation tool, GL retention | **ERPNext core accounting** (already your ADR-001 backend) | GPL-3.0 | M | **Recommended.** The `app_*` tables intentionally don't post to a GL — ERPNext is the ledger. Make it real by fixing the bridge (item 1.1). |

> If you'd rather keep accounting *in-app* (diverging from ADR-001), see **TIER 4** (TigerBeetle). My recommendation is to stay with ERPNext + india_compliance — it's the lowest-effort, most-compliant path and it's open source.

---

### TIER 1 — High-value infrastructure & correctness modules

| # | Gap it fills | Module | License | Effort | My call |
|---|---|---|---|---|---|
| 1.1 | **Broken/missing background workers**: ERP sync worker, IRN retry, GSTR-2B sync, webhook retry, compliance-calendar reminders, FX capture — currently Vercel cron + dead stubs | **Inngest** (serverless-durable, no Redis, Vercel-native) — primary; **Upstash QStash** (you already reference Upstash) or **Trigger.dev** as alternatives; **BullMQ** only if you add Redis | Apache-2.0 (Inngest/Trigger); QStash = SaaS free tier; BullMQ MIT | M | **Recommended (Inngest).** This is the backbone that makes ERP sync, IRN retry, and compliance reminders actually run on Vercel. |
| 1.2 | **Append-only audit log** (ADR-010, 8-yr retention) is hand-rolled, unindexed, populated only where code remembers | **`supa_audit`** (Supabase Postgres audit via triggers) + **`moddatetime`** extension for auto `updated_at` | Apache-2.0 / PostgreSQL | S–M | **Recommended.** You're on Supabase Postgres; both are first-class. Fixes the audit gap *and* the stale-`updated_at` gap in one move. |
| 1.3 | **RBAC scattered** across `requireRole`, `RoleGate`, middleware cookie-check; two pages ungated | **CASL** (isomorphic ability definitions, server + client) — primary; **accesscontrol** (simpler) or **Casbin** (policy files) as alternatives | MIT | M | **Recommended (CASL).** One ability model shared by Server Actions, pages, and nav — replaces the ad-hoc checks. |
| 1.4 | **Bank reconciliation matching not implemented** (CSV import works; no matcher) | If in-app: **fast-fuzzy** (MIT) or **string-similarity** (ISC) for fuzzy payee/ref matching + your own rules. If via ERP: **ERPNext Bank Reconciliation Tool** (item 0.2) | MIT / ISC | M–L | **Recommended.** Prefer ERPNext's tool; if kept in-app, use `fast-fuzzy` (avoid `fuzzball` — GPLv2). |
| 1.5 | **Hand-rolled Kotak-only CSV parser**; can't handle other banks/formats robustly | **PapaParse** (battle-tested CSV) under your bank-profile mappers | MIT | S | **Recommended.** Cheap, robust, unlocks multi-bank statements. |
| 1.6 | **Transactional emails built as raw HTML strings** (quotation/proforma/invoice with Accept/Pay buttons) | **react-email** + `@react-email/components` (JSX email templates, works with your nodemailer) | MIT | S–M | **Recommended.** Cleaner, testable, consistent branding for the customer-facing emails that drive the sales flow. |
| 1.7 | **Sentry installed but never initialized** (no `instrumentation.ts`, no config, DSN unused) | Finish **`@sentry/nextjs`** wiring (instrumentation + `withSentryConfig`); or point the same SDK at self-hosted **GlitchTip** (Sentry-API compatible) to avoid SaaS cost | MIT | S | **Recommended.** Either finish Sentry or drop the dep. GlitchTip if you want self-hosted/free. |
| 1.8 | **Untyped JSONB + no DB-side validation**; insert paths re-declare Zod by hand | **drizzle-zod** (generate Zod from Drizzle schema) for snapshots/addresses/config | Apache-2.0 | S | **Recommended (with caveat).** Being folded into Drizzle v1's first-class schema gen — fine to adopt now, plan the migration. |

---

### TIER 2 — CI/CD, security & supply-chain tooling (currently *absent*)

> There is **no `.github/` at all** and **live secrets are committed**. This tier is mostly free and high-ROI.

| # | Gap it fills | Module | License | Effort | My call |
|---|---|---|---|---|---|
| 2.1 | **No CI** — nothing runs on PR/push | **GitHub Actions** pipeline: `biome check` + `tsc` + `vitest` + Playwright + `next build` | Free | M | **Strongly recommended.** Single biggest tooling gap. |
| 2.2 | **Committed live secrets** | **gitleaks** (pre-commit + CI) + **GitHub secret scanning / push protection**; rotate & purge history with `git filter-repo`/BFG | MIT / native | S–M | **Strongly recommended + urgent.** Rotate the leaked Postgres/Resend/Frappe/VAPID creds regardless of tooling. (Avoid `trufflehog` — AGPL.) |
| 2.3 | **No dependency vuln scanning** (bleeding-edge deps: Next 16, React 19, Tailwind 4 beta, next-auth beta) | **osv-scanner** (Google) + `pnpm audit` in CI + **GitHub Dependabot alerts** | Apache-2.0 / native | S | **Recommended.** |
| 2.4 | **No dependency-update automation** | **Renovate** (or **Dependabot**) | Free | S | **Recommended (Renovate)** — better monorepo/pnpm grouping. |
| 2.5 | **No SAST** | **Semgrep** (OSS) in CI | LGPL-2.1 | S | **Recommended.** (Skip CodeQL — needs paid GitHub Advanced Security for private repos.) |
| 2.6 | **No coverage on the main app** (only `packages/gst`) | **@vitest/coverage-v8** + thresholds; optional **Codecov** | MIT | S | **Recommended.** |
| 2.7 | **commitlint config never runs** (no `commit-msg` hook); pre-commit lints whole repo | Add **`.husky/commit-msg`** + **lint-staged** (scope to staged files) | MIT | S | **Recommended.** Quick correctness/perf fix. |
| 2.8 | **No container image scanning** | **Trivy** (or **Grype**) on the Docker image in CI | Apache-2.0 | S | Optional — worthwhile once CI exists. |

---

### TIER 3 — UX, data quality & cleanup

| # | Gap it fills | Module | License | Effort | My call |
|---|---|---|---|---|---|
| 3.1 | **List pages are custom**; TanStack Table is a dep but underused; accountants need **Excel/CSV export** | Adopt **TanStack Table v8** DataTable pattern (server-side sort/filter/paginate) + **SheetJS (xlsx)** / **export-to-csv** for exports | MIT / Apache-2.0 | M | **Recommended.** High perceived value for finance users; export is a frequent ask. |
| 3.2 | **File-upload UX is bare** (attachments, vendor-bill/inventory import) | **react-dropzone** (drag-drop) over your existing Vercel Blob path | MIT | S | Optional, nice-to-have. |
| 3.3 | **`ui`↔`gst` duplication** + float-vs-banker's-rounding divergence (UI totals can disagree with tax engine) | Internal fix: make `@rapidcircuitry/ui` depend on `@rapidcircuitry/gst`; delete duplicated checksum/INR/words/state/HSN. Optionally **decimal.js** / **big.js** at decimal-string read boundaries | MIT | M | **Recommended (internal).** Correctness bug, not really a new dep — but worth doing. |
| 3.4 | **Dead dependencies** ship in the bundle | Remove **Zustand** (unused) and **TanStack Query** (orphaned, fetches non-existent routes) — or actually adopt them | — | S | **Recommended.** Decide: delete or use. |
| 3.5 | **3 overlapping LLM paths** (web-llm / Groq / HF) for description/normalization | Consolidate behind one abstraction; `@mlc-ai/web-llm` normalizer is currently **orphaned**. Keep the **Vercel AI SDK** if you want a unified provider layer | MIT | M | Optional cleanup; pick one path. |
| 3.6 | **Hand-rolled env access** | **@t3-oss/env-nextjs** (typed env, build-time safety) | MIT | S | Optional — your Zod `env.ts` already works. |

---

### TIER 4 — Advanced / situational (only if the need is real)

| # | Gap it fills | Module | License | Effort | My call |
|---|---|---|---|---|---|
| 4.1 | **OCR for scanned/image vendor bills** (current `unpdf` path only handles digital-text PDFs) | **PaddleOCR PP-StructureV3** (tables) or **Docling** (IBM, digital PDFs→markdown) or a **vision LLM** | Apache-2.0 / MIT | L | Situational. Most distributor invoices (Mouser/DigiKey) are digital — only needed for scanned bills. |
| 4.2 | **In-app double-entry ledger** *(only if you reject ERPNext-as-ledger)* | **TigerBeetle** (Apache-2.0 financial DB, Node client) | Apache-2.0 | L | Not recommended given ADR-001. Listed for completeness. **Skip Medici** — it requires MongoDB; you're on Postgres. |
| 4.3 | **Multi-currency / FX for export invoices + LUT** (RBI reference-rate capture, IGST-refund tracking) | **dinero.js v2** (money) or **money** lib + a scheduled RBI/FBIL rate fetch (job via item 1.1) | MIT | M–L | Situational — Phase 3. Domain logic matters more than the lib. |
| 4.4 | **GST compliance-filing legal gaps** in `@rapidcircuitry/gst` (UTGST mis-classification for Delhi/J&K/Puducherry; MSME 15-day & §43B(h); TDS 194I/194J sub-rates; e-way missing `itemList`; e-invoice URP + float drift) | Prefer **india_compliance** (item 0.1) as source of truth; otherwise targeted fixes to the in-house modules | GPL-3.0 | M | **Recommended to defer to india_compliance** rather than maintain these by hand. |

---

## 3. My suggested starting shortlist

If you want a high-ROI first wave, I'd pick: **2.1 + 2.2 (CI + secret remediation)** → **1.1 (Inngest jobs)** → **1.7 (finish Sentry)** → **0.1/1.0 (fix the ERPNext bridge + deploy india_compliance)** → **1.2 (audit/updated_at)** → **3.4 (kill dead deps)**. That stabilizes the foundation before adding features.

## 4. Explicitly evaluated & *not* recommended

- **Medici** — needs MongoDB; you're Postgres-only.
- **currency.js** — float-based; conflicts with your bigint-paise correctness.
- **fuzzball** — GPLv2 (use `fast-fuzzy`/`string-similarity` instead).
- **trufflehog** — AGPL (use `gitleaks`).
- **CodeQL** — needs paid GitHub Advanced Security for private repos (use `Semgrep`).
- **Turborepo** — your ADR-002 explicitly defers it; not needed at this scale.

---

*Tell me which numbered items to integrate (and which to skip), and I'll implement them on `claude/hopeful-goodall-5o5c4i`.*
