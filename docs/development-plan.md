# Caropet / RAPID CIRCUITRY — In-house Accounting & Project Tracking SaaS

**Owner**: Aditya Chilka (CEO, Caropet Technologies Pvt Ltd)
**Drafted**: 2026-05-09
**Status**: Awaiting approval to begin scaffolding
**Repo path**: `/Users/adityachilka/Rapidcircuitry-Inovice generator`

---

## 0 · Executive summary

Build a single internal SaaS that gives the CEO end-to-end transparency over Caropet's books, projects, and cash — and is architected from day one so it can later be productized for other electronics SMBs in India.

- **Foundation**: hybrid — **ERPNext (Frappe Cloud, managed)** as the headless accounting + inventory engine, **Next.js 15 (Vercel)** as the modern UI layer, REST + webhooks between them. We get battle-tested India GST + double-entry without rewriting it; we own UX, dashboards, project tracking, and portals.
- **MVP scope (10 weeks)**: financial cycle — Quotation → Proforma → Tax Invoice with e-invoice IRN + letterhead PDFs; PO → GRN → Vendor Bill with GSTR-2B reconciliation; CEO cash dashboard; PWA shell with push-to-approve.
- **Phase 2 (weeks 11–16)**: project tracking — projects with type (one-shot PCB / EMS / IoT consulting), versioned BOMs, time + expense logging, per-project P&L.
- **Phase 3 (weeks 17–22)**: customer + vendor + CA portals, TDS module, export invoices + LUT tracking, deeper reporting.
- **Phase 4 (weeks 23+)**: hardening + productization prep — multi-tenancy, advanced analytics, optional WhatsApp approvals, Aadhaar eSign.
- **Build mode**: solo (Aditya) + Claude Code AI agents. Realistic 3–4 months calendar to MVP, ~22 weeks to feature-complete v1.
- **Run cost target**: ~₹9–13k/month all-in (Frappe Cloud + Vercel + IRP + Postgres + storage + sundry SaaS).

---

## 1 · Confirmed inputs (from the four-round interview)

| Decision | Value | Implication |
|---|---|---|
| Scope | Internal-first, productize later | Single-tenant first; `org_id` plumbed everywhere from day 1 |
| Business model | Mix: PCB design + EMS + IoT consulting | Project type is a discriminator; revenue recognition differs per type |
| Current stack | Spreadsheets only | Greenfield data model; opening balances seeded from Caropet FY25-26 audit |
| Compliance | E-invoicing + e-way bill + TDS + exports/LUT | Full Indian compliance stack from MVP, not deferred |
| Legal entity | Single PAN + GSTIN under Caropet (TG, 36AAJCC4328F1ZR) | One set of books; "RAPID CIRCUITRY" is the brand on documents |
| Inventory | Hybrid (some stock + per-project procurement) | ERPNext inventory + BOM modules used; not bypassed |
| Documents on letterhead | Sales + procurement + engineering + financial (all four) | Single PDF template engine that handles all doc types |
| Users | CEO + accountant/PMs + engineers/sales + external portals | Full RBAC from MVP; portal users delivered in Phase 3 |
| Foundation | Hybrid: ERPNext backend + Next.js frontend | Two repos / two deploy targets; shared API contract |
| Source files | `/Users/adityachilka/Documents/` scanned | Company config seeded into `/config/company.json` |
| Hosting | Managed cloud (Frappe Cloud + Vercel) | Zero ops burden; trade ~₹3k/mo extra for sleep |
| MVP modules | Invoicing+IRN+letterhead AND Vendor PO + GSTR-2B reco | Project tracking deferred to Phase 2 |
| Letterhead | Design from logo + brand | Generate 3 mockups for selection in week 1 |
| Team | Solo + Claude Code AI | Plan structured around one human; AI agents for parallelizable tracks |
| Timeline | 3–4 months to MVP + project tracking + portal | Aggressive but achievable; cut portals first if slipping |
| CEO approvals | PWA + push notifications | Web-push + service worker; no native app needed for v1 |

---

## 2 · Pre-extracted company config

All real Caropet data is now captured in [`/config/company.json`](../config/company.json). Every module reads from there — no hard-coded GSTINs, addresses, or bank details anywhere in code.

Key facts loaded:

```
Legal entity : Caropet Technologies Private Limited (CIN U74999TG2021PTC150690)
Trade name   : RAPID CIRCUITRY
GSTIN        : 36AAJCC4328F1ZR (Telangana, state code 36)
PAN          : AAJCC4328F (verify against PAN card)
Address      : 6-3-628/7/1, Anand Nagar Colony, Hyderabad TG 500004
Bank         : Kotak Mahindra, A/c 5545498909, IFSC KKBK0007461
Default SAC  : 998314 (IT/consulting); GST 18%
Doc series   : RC/2026-27/NNNN (tax invoice), PI/2026-27/NNNN (proforma)
FY           : 2026-27 (1 Apr 2026 → 31 Mar 2027)
Logo         : ~/Documents/Design-Assets/RAPID_CIRCUITRY-removebg-preview.png
```

**Action for you**: open `/config/company.json`, confirm or correct the **PAN** and the **brand primary color** (currently set to `#C8102E` from the template wordmark — replace with the exact brand hex if different).

**Security note**: `/config/company.json` contains real entity data. Once a git repo is initialised, it must be `.gitignore`d and a redacted `company.example.json` committed in its place.

---

## 3 · System architecture

```
                    +-------------------------------+
                    |  Aditya / accountant / CEO    |
                    |  Engineers / sales / clients  |
                    +---------------+---------------+
                                    |
                                    | https
                                    v
+----------------------------------------------------------------+
|                       Next.js 15 (Vercel)                      |
|   App Router · Server Components · Edge for static · PWA       |
|                                                                |
|   - CEO dashboards (cash, P&L, project P&L, ageing)            |
|   - Quotation / Proforma / Invoice composer                    |
|   - PO / GRN / Vendor bill UI                                  |
|   - Project tracker + time/expense logging                     |
|   - Customer + vendor + CA portals                             |
|   - PWA shell + Web Push for approvals                         |
|   - Auth.js with role-based gating                             |
+--------------------+-------------------------+-----------------+
                     |                         |
        REST + webhook                webhooks for events
                     |                         |
                     v                         v
+----------------------------------------------------------------+
|                ERPNext v15 (Frappe Cloud, private)             |
|                                                                |
|   - Chart of accounts, double-entry journal                    |
|   - Customer / Supplier / Item masters                         |
|   - Sales / Purchase invoice lifecycle                         |
|   - GST: india_compliance app                                  |
|       * GSTIN auto-validation                                  |
|       * GSTR-1 / 3B / 9 JSON export                            |
|       * IRN + e-way bill via NIC IRP                           |
|       * GSTR-2B fetch + reconciliation                         |
|   - BOM, Stock Entry, Work Order (for EMS)                     |
|   - Custom DocTypes (added by us):                             |
|       * Project (one-shot / EMS / consulting variants)         |
|       * BOM Version (EBOM / MBOM)                              |
|       * Engineering Milestone                                  |
|       * PCB Stackup                                            |
+--------------------+-------------------------+-----------------+
                     |                         |
              shared Postgres            background jobs
                     |                         |
                     v                         v
+--------------------+----+        +-----------+----------------+
|  Postgres (managed)     |        |  Workers / Jobs            |
|  - Frappe schema        |        |  - PDF render queue        |
|  - app_* schema (ours)  |        |  - IRP retry on failure    |
|    for analytics views, |        |  - GSTR-2B nightly sync    |
|    project trackers,    |        |  - Bank statement parse    |
|    notification log     |        |  - Web Push delivery       |
+-------------------------+        +----------------------------+

External integrations:
  - NIC IRP (e-invoice)              - Razorpay (payment links)
  - NIC EWB portal (e-way bills)     - Twilio/MSG91 (SMS/WA fallback)
  - GSTN (GSTR-2B fetch)             - Digio (Aadhaar eSign, Phase 3)
  - Kotak bank statement (CSV/API)   - Vercel Blob (PDF/attachment storage)
```

### Repo layout

```
/Users/adityachilka/Rapidcircuitry-Inovice generator/
├── apps/
│   ├── web/                # Next.js 15 (Vercel)
│   ├── pdf-svc/            # FastAPI + WeasyPrint for letterhead PDFs
│   └── erpnext-custom/     # Custom app installed on Frappe Cloud
├── packages/
│   ├── company-config/     # Reads /config/company.json, exports typed accessors
│   ├── gst/                # Indian GST utilities (HSN/SAC, GSTIN validate, place-of-supply)
│   ├── pdf-templates/      # JSX/HTML templates rendered by pdf-svc
│   ├── ui/                 # Shared React components (Tailwind + shadcn)
│   └── webhooks/           # Frappe → Next.js event contracts
├── config/
│   ├── company.json        # ★ Source of truth (gitignored once repo init'd)
│   ├── company.example.json
│   ├── chart-of-accounts.csv
│   └── irp-secrets.example.env
├── scripts/                # One-shot ops: opening balance import, COA load
├── docs/
│   ├── development-plan.md  # ← this file
│   ├── architecture.md
│   ├── compliance-checklist.md
│   └── adrs/               # Architecture Decision Records
└── tests/
```

### Why hybrid (not pure ERPNext, not pure Next.js)

- **Pure ERPNext** would ship in 3–4 PM but lock CEO/clients into a dated Frappe UI and make productization to a SaaS painful (you'd be selling "ERPNext with our skin", which any competitor can clone).
- **Pure Next.js** would mean rewriting double-entry, GST 2B reconciliation, BOM costing, and the GSTR JSON exporters yourself — 9–14 PM minimum, and the long pole is accounting correctness, not UI.
- **Hybrid** keeps what's commodity (ledger, compliance) on ERPNext and invests our time on what's differentiated (CEO transparency, PCB-aware project tracking, polished portals). When we productize, we can swap ERPNext for our own engine progressively without throwing away the UX.

---

## 4 · Module breakdown

### Sales side
1. **Customer master** — GSTIN auto-fetch (place of supply derived), credit limit, payment terms override.
2. **Item / service master** — HSN/SAC, default rate, GST rate, business unit (Design / EMS / Consulting).
3. **Quotation** — multi-line, validity 30 days, send-as-PDF, accept/reject tracking.
4. **Proforma invoice** — converts from quotation, valid 15 days, used for advance payments.
5. **Tax invoice** — e-invoice IRN auto-generated for B2B once threshold triggers, QR + signed JSON embedded in PDF.
6. **Credit / debit notes** — linked to original invoice; auto-amends GSTR-1.
7. **Receipt** — payment recording, allocation against invoices, bank reconciliation feed.

### Purchase side
1. **Vendor master** — GSTIN, MSME status (for 45-day payment rule), TDS section default.
2. **Purchase Order** — links to project (optional), approval workflow > ₹50k.
3. **Goods Receipt Note (GRN)** — receives against PO, stock entry trigger.
4. **Vendor bill** — entry + GSTR-2B reconciliation match (auto-link or flag mismatches).
5. **Payment voucher** — TDS auto-deduction, payment instruction generation.

### Compliance
1. **GST returns** — GSTR-1 (monthly/QRMP), 3B, 9, 9C — JSON export from ERPNext via `india_compliance`.
2. **E-invoice IRN** — NIC IRP primary; ClearTax IRP as backup. Auto-fire on B2B invoice submit.
3. **E-way bill** — auto-generated for goods movement > ₹50k inter-state.
4. **TDS** — section-wise (194C, 194J, 194Q) deduction at vendor payment; 26Q/24Q quarterly export.
5. **LUT renewal** — calendar reminder + RFD-11 metadata storage.
6. **Export invoice** — LUT-linked, foreign-currency support, FX rate from RBI reference, IGST refund tracking.
7. **Books retention** — 8-year append-only ledger snapshots; per-FY export to long-term S3.

### Project tracking (Phase 2)
1. **Project** — type (Design / EMS / Consulting), customer, fixed-fee or T&M, milestones.
2. **BOM Version** — EBOM (engineering) and MBOM (manufacturing) with diff view, component MPN, qty, alternate parts.
3. **Time logging** — engineers log against project + activity (design / firmware / review).
4. **Expense logging** — receipts upload, project-tagged, reimbursable flag.
5. **Project P&L** — billed revenue minus (BOM cost + labour cost + overhead allocation + freight).
6. **Milestone billing** — auto-create proforma/tax invoice at milestone completion.

### Reporting & dashboards
1. **CEO cockpit** — cash position, MTD revenue, ageing receivables/payables, top 5 projects by P&L, WIP inventory value, GST liability accrual.
2. **Accountant view** — daybook, ledger lookup, trial balance, P&L, balance sheet, GSTR drafts.
3. **PM view** — project list with health (RAG), upcoming milestones, time logged this week, vendor PO status.
4. **Engineer view** — my projects, log time/expense, view BOM.
5. **Portals (Phase 3)** — client (invoices, quote approval, project status); vendor (PO list, submit invoice, payment status); CA (read-only books).

### Approvals (PWA)
1. **Push subscription** — CEO installs PWA; service worker registers Web Push.
2. **Approval queue** — PO > ₹50k, vendor invoice > ₹2L, payment > ₹1L, customer credit limit override.
3. **Approve / reject inline** — single tap, optional comment, reason captured for audit.
4. **Audit log** — every approval/rejection captured with actor, timestamp, IP.

---

## 5 · Phased delivery plan

### Phase 1 — MVP financial cycle (weeks 1–10)

| Week | Deliverable | Owner | Done criteria |
|---|---|---|---|
| 1 | Frappe Cloud signup, custom app skeleton, Next.js + Vercel scaffold, `/config/company.json` consumed end-to-end | You + AI | Hello-world Caropet name on web; ERPNext loads with company seeded |
| 1 | Letterhead design — 3 mockups generated, you pick one | AI (designer agent) | Single locked-in `letterhead.pdf` template + JSON schema for variable regions |
| 2 | Customer + Vendor + Item masters wired (Frappe DocTypes + Next.js CRUD pages) | You + AI | First 5 customers + 5 vendors entered |
| 3 | Quotation → Proforma flow (no e-invoice yet); WeasyPrint PDF on letterhead | You + AI | First real quote sent from system to a real client |
| 4 | Tax invoice flow + GST 18% breakup + amount-in-words + Kotak bank QR | You + AI | First B2B tax invoice rendered, downloaded, sent |
| 5 | E-invoice IRN integration (NIC IRP); QR + signed JSON embedded | AI (integration agent) | Test IRN generated against NIC sandbox; production toggle behind feature flag |
| 6 | Purchase Order + Goods Receipt Note | You + AI | First Caropet PO sent from system |
| 7 | Vendor bill entry + GSTR-2B fetch + reconciliation matcher | AI (compliance agent) | Last month's GSTR-2B reconciled in system end-to-end |
| 8 | Payments in/out, bank statement CSV import (Kotak format), basic CEO dashboard tiles | You + AI | Cash position tile shows correct number against bank balance |
| 9 | PWA shell + Web Push + approval queue (POs > ₹50k) | You + AI | You receive a push, tap, approve a real PO from your phone |
| 10 | UAT with you + accountant; bug fix; production cutover; spreadsheet for parallel run only | You | First real invoice issued from new system, confirmed by your accountant |

### Phase 2 — Project tracking (weeks 11–16)

| Week | Deliverable |
|---|---|
| 11 | Project DocType + UI; link to customer; type discriminator |
| 12 | BOM versioning (EBOM + MBOM) with diff view |
| 13 | Time logging UI for engineers + expense submission with receipt upload |
| 14 | Per-project P&L roll-up (billed minus BOM + labour + overhead) |
| 15 | Milestone-based invoicing (auto-create proforma at milestone tick) |
| 16 | CEO project dashboard (top 5 by margin, WIP, overdue milestones) |

### Phase 3 — Portals + advanced compliance (weeks 17–22)

| Week | Deliverable |
|---|---|
| 17 | Customer portal — login, invoice list, quote approval, project status read-only |
| 18 | Vendor portal — submit invoice, see PO status, payment ETA |
| 19 | TDS module — section-wise deduction, 26Q quarterly export |
| 20 | Export invoices — LUT-linked, multi-currency, FX rate capture, IGST refund tracking |
| 21 | CA read-only role + audit log surfacing for any user |
| 22 | Reporting hardening — trial balance, P&L, BS, GST returns dry-run |

### Phase 4 — Hardening + productization prep (weeks 23+)

- Multi-tenancy refactor (`org_id` becomes the partition key everywhere).
- Aadhaar eSign via Digio for invoice/PO digital signatures.
- WhatsApp Business API approvals (alternative to PWA push).
- Advanced analytics — cohort revenue, project margin trends, vendor performance scorecards.
- Self-hosted observability (Plausible + Sentry + Logtail) before any external customer.

---

## 6 · Tech stack — pinned versions

| Layer | Choice | Why |
|---|---|---|
| Frontend framework | **Next.js 15 (App Router, RSC)** | Modern, edge-friendly, broad familiarity |
| UI kit | **Tailwind CSS v4 + shadcn/ui** | Fast iteration, accessible defaults, easy to brand |
| State | **TanStack Query v5 + Zustand** | Server state vs UI state cleanly separated |
| Auth | **Auth.js v5 (NextAuth)** with email magic link + OTP fallback | No vendor lock-in; OTP friendlier for non-tech users |
| Backend (accounting) | **ERPNext v15 on Frappe Cloud** | India compliance maturity; no DevOps |
| GST + IRP layer | `india_compliance` Frappe app | NIC IRP, e-way bill, GSTR JSONs, GSTR-2B fetch |
| Custom backend (project) | **Next.js Route Handlers / Server Actions** | Stay in one codebase; only spin up FastAPI if hot-path Python is needed |
| PDF | **WeasyPrint (Python, FastAPI microservice)** | Best CSS Paged Media support for paginated invoice PDFs |
| Database | **Postgres (managed)** | ERPNext + our analytics views share the same Postgres |
| Cache / queue | **Upstash Redis + BullMQ** | IRP retry queue, Web Push fan-out |
| Object storage | **Vercel Blob (private)** | Tightly integrated with Vercel; private by default |
| Email | **Resend** | Cheap, clean DX, good deliverability for invoices |
| Push | **Web Push (VAPID, native browser)** | No vendor; works on iOS PWA since 16.4 |
| Observability | **Sentry + Vercel Analytics + Logtail** | One pane for errors, perf, logs |
| Type safety | **TypeScript 5.x strict + Zod** at IO boundaries | Validate every external payload (IRP, bank CSV) |
| Tests | **Vitest + Playwright + pytest** (for pdf-svc) | Standard mix |
| Lint/format | **Biome** | Single tool, faster than ESLint+Prettier |
| Package manager | **pnpm** with workspaces | Monorepo without Turborepo overhead initially |

---

## 7 · Compliance checklist (FY 2026-27, India)

A complete copy lives at `docs/compliance-checklist.md` once scaffolded. Highlights:

- **GSTR-1** monthly (or QRMP if AATO ≤ ₹5 cr) — auto-generated JSON via `india_compliance`.
- **GSTR-3B** monthly — match GSTR-2B for ITC; do NOT claim provisional ITC (Rule 36(4) eliminated since 1 Jan 2022).
- **GSTR-9 / 9C** annual — applies once AATO crosses ₹2 cr / ₹5 cr.
- **E-invoice** — track Caropet AATO; flip the `eInvoiceApplicable` flag in `company.json` once threshold crossed; once on, never off, every B2B must have IRN.
- **30-day IRP rule** — applies once AATO ≥ ₹10 cr; daily background job will reject invoices older than 30 days that are missing IRN.
- **E-way bill** — auto-generate for goods movements > ₹50k inter-state.
- **TDS** — auto-deduct at vendor payment per section default; 26Q quarterly export.
- **LUT** — annual renewal calendar entry on 1 Mar each year.
- **HSN digits** — start at 4-digit (Caropet AATO < ₹5 cr likely), upgrade to 6 once crossed; 8-digit mandatory for any export.
- **8-year retention** — append-only ledger, per-FY archive to S3 Glacier annually.

---

## 8 · Letterhead design brief

Existing brand from your invoice templates:

- Wordmark: **RAPID CIRCUITRY** in red (~`#C8102E`, sans-serif, bold/wide tracking).
- Subtitle: "Caropet Technologies Private Limited" in dark grey, smaller weight, sits visually inside/below the wordmark.
- Header continues with the registered address, GSTIN, CIN, phone, email — all left-aligned, single column.
- Body area is white with a thin grey rule below the header.
- Footer is small italic grey: payment terms + computer-generated notice + brand line repeat.

I'll generate **3 letterhead variants** in week 1:

1. **Minimal** — close to your current template, but with proper logo embedded (not text wordmark) and tighter typography.
2. **Premium** — adds a subtle accent rule, brand color band, and engineering-themed dotted background watermark; positions you closer to top-tier EMS firms.
3. **Modern startup** — cleaner sans-serif, more whitespace, footer reduced to one line; fits when pitching IoT / consulting clients.

You pick one. Selected variant becomes the canonical PDF template for **all** documents (sales + procurement + engineering + financial), with variable regions:

- header invariants (logo, address, GSTIN, CIN, phone, email)
- document-type ribbon (TAX INVOICE / PROFORMA / QUOTATION / PURCHASE ORDER / DELIVERY CHALLAN / CREDIT NOTE / DEBIT NOTE / RECEIPT / EXPORT INVOICE / PROJECT REPORT / BOM)
- party block (Bill To / Ship To)
- line items table
- totals + tax breakup
- amount in words
- bank details (suppressible per doc type)
- footer notes (per doc type)
- IRN + signed QR (auto-injected when e-invoice applicable)

---

## 9 · Database highlights

ERPNext owns most schema. Our `app_*` schema in the same Postgres adds:

- `app_org` — single row for now (Caropet); structure ready for future tenants.
- `app_project` — id, code, customer_id (FK to ERPNext `tabCustomer`), type, status, billing_mode, currency, owner_user.
- `app_project_milestone` — project_id, name, due_date, billing_amount, status.
- `app_bom_version` — project_id, version, kind ('EBOM'|'MBOM'), revision, parent_version_id (for diffs).
- `app_bom_line` — version_id, ref_des, mpn, manufacturer, qty, unit_cost, alternates_json.
- `app_time_entry` — user_id, project_id, activity, hours, date, billable.
- `app_expense` — user_id, project_id, amount, currency, receipt_blob_url, status.
- `app_approval` — entity_type, entity_id, requested_by, approver_id, decision, decided_at, reason.
- `app_notification` — user_id, channel ('push'|'email'|'wa'), payload_json, sent_at, read_at.
- `app_audit_log` — append-only; row-level for compliance.

ERPNext schemas (`tabCustomer`, `tabSales Invoice`, `tabPurchase Order`, etc.) are read-through joined views in Next.js so the UI stays one query away from full data.

---

## 10 · Risk register

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| 1 | NIC IRP downtime kills invoicing | Med | High | Dual IRP (NIC primary + ClearTax/Cygnet backup), retry queue, allow draft invoices to queue offline |
| 2 | Solo + AI burnout / scope creep | High | High | Hard 2-week sprint cadence; cut Phase 3 first if slipping; weekly demo to yourself |
| 3 | E-invoice threshold flip mid-year | Low | High | `eInvoiceApplicable` flag in `company.json`; one-day flip exercise pre-rehearsed |
| 4 | GSTR-2B reco mismatches | High | Med | Build mismatch UI from week 7; never auto-claim ITC without human accept |
| 5 | Letterhead visual-quality regression | Med | Med | Lock template via golden PDF tests (pixel diff threshold) |
| 6 | Productization rewrite trap | Med | High | Plumb `org_id` everywhere from MVP; even single-tenant queries filter by it |
| 7 | Frappe Cloud lock-in | Low | Med | GPL escape hatch — full DB export possible; keep custom DocTypes in our own app repo |
| 8 | Bank statement format drift (Kotak) | Low | Low | Parser library with versioned schemas; manual upload fallback |
| 9 | Compliance rule change (GST/TDS rates) | High | Low | All rates in `company.json`; never hard-coded; quarterly review checklist |
| 10 | PWA push not delivering on iOS | Med | Med | Email + SMS fallback for high-value approvals; WhatsApp as Phase 4 redundancy |

---

## 11 · Cost projection

### One-time / setup
- Domain (`accounting.rapidcircuitry.com`) — already owned.
- Frappe Cloud setup — ₹0 (DIY) to ₹15k (managed setup partner).
- Letterhead design (3 variants by AI) — ₹0.
- IRP partner onboarding (NIC free; ClearTax ~₹5k setup if used).
- Aadhaar eSign account (Digio / eMudhra) — ₹2–5k, **Phase 3+** only.
- **Total one-time**: ₹0–25k depending on choices.

### Monthly run cost (steady state)

| Item | Cost (₹/mo) |
|---|---|
| Frappe Cloud (private bench, ~2 vCPU / 4GB) | 4,000 |
| Vercel (Pro, single project) | 1,800 |
| Managed Postgres (16GB, single AZ) | 1,200 |
| Upstash Redis | 0–500 |
| Vercel Blob (50 GB invoices/attachments) | 200 |
| Resend (10k emails/mo) | 1,500 |
| NIC IRP | 0 (free) |
| ClearTax IRP backup (if used) | 0–2,000 |
| Sentry / Logtail | 0–800 |
| Twilio/MSG91 SMS+WA fallback | 500–1,500 |
| Misc (domain renewal, certs amortised) | 100 |
| **Total** | **~₹9,300–13,600/mo** |

Within target with optional items kept off until needed.

### Build "cost" (your time)
- Solo + AI realistic velocity: **~12–15 hrs/week your time + Claude Code agents on parallelizable tracks**.
- MVP 10 weeks × 14 hrs ≈ **140 hrs of your time** to ship Phase 1.
- Phase 2 + 3 add **~120 hrs** combined.
- Total to v1 feature-complete: **~260 hrs over 22 weeks** — sustainable alongside CEO duties if you carve a 2-hour daily window.

---

## 12 · Solo + Claude Code execution patterns

Workflow conventions to keep velocity up:

1. **One sprint = two weeks**, sprint-zero is week 0 (this approval + scaffolding).
2. **Sprint plan in `/docs/sprints/SPRINT_NN.md`** — what ships, definition of done, blockers, demo notes.
3. **AI delegation map**:
   - `coder` agent → write feature code, with TDD where it costs nothing.
   - `code-reviewer` agent → review every PR before merge to `main`.
   - `tester` agent → write Vitest/Playwright/pytest as feature lands.
   - `security-auditor` agent → run before any release tag.
   - `researcher` agent → for compliance changes, IRP API drift, vendor rotations.
4. **Definition of Done** for any feature: code merged, unit + integration test pass, manual UAT pass, PDF golden test pass (if doc-impacting), Sentry error budget intact.
5. **No production deploy on Fridays.** Period.
6. **Weekly self-demo** every Friday — record a 5-min Loom of what shipped that week, file under `/docs/demos/`.

---

## 13 · Immediate next actions (week 0 — what we do once you approve)

1. **You confirm or correct PAN + brand primary color** in `/config/company.json`.
2. **You sign up for Frappe Cloud** — I'll provide step-by-step; ~10 min.
3. **Approve IRP choice** — NIC primary (free) only, or NIC + ClearTax backup (recommended).
4. **Confirm logo** at `~/Documents/Design-Assets/RAPID_CIRCUITRY-removebg-preview.png` is the canonical brand file (or point to a higher-res version).
5. **Upload Caropet FY25-26 closing trial balance** — I'll write a script to import as opening balances; critical for accurate as-of-today cash and ledger from day 1.
6. **Approve scaffolding go-ahead** — I create the monorepo (Next.js + pdf-svc + ERPNext custom app skeleton), commit `/config/company.json` (gitignored) + `company.example.json`, and ship the first PR end of week 1 with letterhead mockups + customer master + Caropet seeded.

After approval, the very next concrete artifacts I produce are:

- `apps/web` Next.js 15 scaffold with shadcn + Tailwind, reading `/config/company.json`.
- `apps/pdf-svc` FastAPI + WeasyPrint with first letterhead template wired.
- `apps/erpnext-custom` Frappe app skeleton (DocType stubs for `Project`, `BOM Version`, etc.).
- `docs/sprints/SPRINT_01.md` — first 2-week sprint plan, fully scoped.
- 3 letterhead PDFs at `/docs/letterhead-mockups/` for you to pick from.

---

## 14 · Open questions (low priority, can settle anytime)

1. Will FY25-26 audited trial balance be available for opening-balance import? (impacts day-1 dashboard accuracy)
2. Any non-Kotak bank accounts now or planned? (impacts bank statement parser scope)
3. Do you currently have a CA you want read-only access for, and from which date? (impacts Phase 3 scope)
4. Any existing customer/vendor master in spreadsheet form to import? (impacts week 2 data load)
5. Foreign clients currently or planned in next 6 months? (escalates export module priority)
6. Office printer + signed-PDF workflow needs, or fully digital? (impacts Phase 4 eSign priority)

None block scaffolding; we settle them as the relevant module lands.

---

**End of plan. Awaiting your approval to begin scaffolding (week 0 / sprint 0).**
