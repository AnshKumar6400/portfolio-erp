# SPRINT_01 — Weeks 1–2: Company Settings UI + Masters + First Letterhead PDF

| Field | Value |
|---|---|
| **Sprint** | 01 |
| **Duration** | 2 weeks (2026-05-18 → 2026-05-29) |
| **Theme** | Admin foundation: editable company config, master data CRUD, first real PDF |
| **Daily budget** | ~2 hrs Aditya + AI agents on parallelizable tracks |
| **Prev sprint** | [SPRINT_00](SPRINT_00.md) |
| **Next sprint** | [SPRINT_02](SPRINT_02.md) |
| **Key ADRs** | [ADR-003](../adrs/ADR-003-weasyprint-pdf.md) · [ADR-004](../adrs/ADR-004-authjs-email-otp.md) · [ADR-008](../adrs/ADR-008-zod-at-boundaries.md) · [ADR-011](../adrs/ADR-011-company-json-with-db-override.md) |

---

## Goals

By end of week 2, the following must be true:

- [ ] CEO can log in and edit operational company config fields (banking, LUT, branding, contact) via the Settings UI — every change audited in `app_audit_log`.
- [ ] Customer master: create/edit/list with GSTIN auto-validation, place-of-supply derived, credit limit, payment terms — synced to ERPNext.
- [ ] Vendor master: create/edit/list with GSTIN, MSME flag, TDS section default — synced to ERPNext.
- [ ] Item/service master: create/edit/list with HSN/SAC, rate, GST rate, business unit — synced to ERPNext.
- [ ] First letterhead PDF renders correctly from `pdf-svc` with the selected letterhead variant: company header, address, GSTIN, CIN, font, header repeating on multi-page.
- [ ] Golden-file PDF regression test committed to CI.

---

## User Stories

### US-01 — Company Settings UI

**As the CEO**, I want to edit company operational settings (bank account, LUT details, branding, contact email) through a UI so I do not need a developer for routine updates.

**Acceptance criteria:**
- Settings page at `/app/settings`, accessible only to `role = ceo` (Edge Middleware enforced).
- Sections rendered per [admin-settings-ui spec](../admin-settings-ui.md): Legal Entity (read-only), GST (read-only except `lutArn`, `lutValidFrom`, `lutValidTo`, `eInvoiceApplicable`), Banking (editable), Branding (editable), Contact (editable), Defaults (editable: payment terms, validity days).
- Every editable field validated by Zod schemas from `@rapidcircuitry/gst` or inline rules per [ADR-008](../adrs/ADR-008-zod-at-boundaries.md); invalid input shows field-level error, not a page-level toast.
- On save: DB override written to `app_company_config`; `app_audit_log` row written with `before_json` and `after_json`.
- UI shows both the file default and the active DB override side-by-side; "Reset to default" button deletes the DB row.
- Read-only fields show tooltip: "Contact your developer to change this field."
- Fully mobile responsive — CEO edits from his phone.

### US-02 — Customer Master

**As the accountant**, I want to create and manage customers so I can issue invoices to them.

**Acceptance criteria:**
- CRUD at `/app/masters/customers`.
- Fields: legal name, trade name, GSTIN (validated by `GstinSchema`), billing address (line1, city, state code, pincode), shipping address (optional, defaults to billing), credit limit (₹), payment terms (days), primary email, phone.
- Place of supply auto-derived from GSTIN state code; displayed read-only next to the GSTIN field.
- Invalid GSTIN shows an inline field error before the API call is made.
- Customer created in ERPNext via `POST /api/resource/Customer`; ERPNext document name (`CUST-XXXXX`) shown on success.
- List view columns: name, GSTIN, city, credit limit, outstanding balance (pulled from ERPNext ledger).

### US-03 — Vendor Master

**As the accountant**, I want to create and manage vendors so I can process purchase orders and bills.

**Acceptance criteria:**
- CRUD at `/app/masters/vendors`.
- Fields: legal name, GSTIN (validated), billing address, MSME flag (boolean), Udyam registration number (shown only when MSME = true), TDS section default (`194C` / `194J` / `194Q` / `none`), payment terms (days), primary email, bank details (account name, account number, IFSC — for payment instructions).
- MSME flag stored in ERPNext `Supplier` custom field; used for 45-day payment rule reminder in SPRINT_04.
- Vendor created in ERPNext as `Supplier` via Frappe REST API.

### US-04 — Item/Service Master

**As the accountant or engineer**, I want to create items and services so they can be added to quotations and invoices.

**Acceptance criteria:**
- CRUD at `/app/masters/items`.
- Fields: item name, item code (auto-generated from name slug if blank), type (`product` / `service`), HSN code (validated by `HsnSacSchema`, 4/6/8 digits) or SAC code, default unit rate (₹), GST rate (validated by `TaxRateSchema`: 0/5/12/18/28), business unit (`DESIGN` / `EMS` / `CONSULTING`), description (optional).
- Item created in ERPNext as `Item` via Frappe REST API.
- List view columns: code, name, type, HSN/SAC, default rate, GST%, business unit.

### US-05 — First Letterhead PDF

**As Aditya**, I want a real letterhead PDF generated from the system so I can confirm brand quality before issuing any invoice.

**Acceptance criteria:**
- `POST /render` on `pdf-svc` accepts `{ "type": "letterhead_only" }` payload and returns `application/pdf`.
- Rendered PDF shows: logo (fetched from Vercel Blob URL, not local path), RAPID CIRCUITRY wordmark in `branding.primaryColor` (`#C8102E`), "Caropet Technologies Private Limited" subtitle, full registered address, GSTIN, CIN, phone, email.
- Header repeats on every page — tested with a 3-page render (`{ "type": "letterhead_only", "pages": 3 }`).
- Footer on every page: `operationalDefaults.footerText` + "Page N of M".
- Selected font (Inter or Plus Jakarta Sans) loads correctly — bundled as a file in `pdf-svc/static/fonts/`, not fetched from Google Fonts at render time.
- Golden-file test: `tests/pdf/letterhead_golden.pdf` committed; CI runs `pdf2image` + `Pillow` pixel diff with ≤0.5% threshold; any layout-altering change fails CI.

---

## Per-Day Breakdown

### Week 1

| Day | Date | Aditya (~30 min) | AI agents |
|---|---|---|---|
| Mon | 2026-05-18 | Approve Settings UI wireframe; upload logo to Vercel Blob; note Blob URL | Build `/app/settings` page scaffold with section layout; wire `getCompanyConfig()` into Settings form initial values |
| Tue | 2026-05-19 | Test Settings UI: edit bank account number; verify audit log row in DB | Implement `app_company_config` Route Handler (GET + POST); Zod validation on all editable fields; `app_audit_log` write on save |
| Wed | 2026-05-20 | Enter 3 real Caropet customers via customer master UI | Build customer master list + create + edit pages; Frappe REST `POST /api/resource/Customer`; `GstinSchema` inline validation |
| Thu | 2026-05-21 | Enter 3 real Caropet vendors via vendor master UI | Build vendor master CRUD; MSME conditional fields; TDS section select; Frappe `Supplier` create |
| Fri | 2026-05-22 | Enter 5 real items (PCB design, EMS assembly, IoT consulting, bare board, components) | Build item master CRUD; `HsnSacSchema` + `TaxRateSchema` validation; ERPNext `Item` create |

### Week 2

| Day | Date | Aditya (~30 min) | AI agents |
|---|---|---|---|
| Mon | 2026-05-25 | Review letterhead HTML render in browser; note any font/spacing issues | Implement letterhead HTML/CSS template (selected variant); Jinja2 context from `getCompanyConfig()`; logo fetched from Vercel Blob URL |
| Tue | 2026-05-26 | Print letterhead PDF on paper; check brand quality, font size, logo resolution at print | Fix layout issues; verify header repeats on multi-page; add footer with page counter |
| Wed | 2026-05-27 | — | Vitest integration tests for Settings Route Handler (create, read, update, reset-to-default); Playwright smoke test: load `/app/settings`, edit a field, verify toast |
| Thu | 2026-05-28 | — | Generate golden-file `letterhead_golden.pdf`; write pytest golden-file test using `pdf2image` + `Pillow`; add to CI workflow |
| Fri | 2026-05-29 | Self-demo (see script below); record Loom; file link in `docs/demos/sprint-01.md` | Fix any demo-blocking bugs discovered during demo run |

---

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Logo file is a local absolute path in `company.json` — inaccessible by Render pdf-svc | High | Medium | Day 1 Week 2: upload logo to Vercel Blob; update `branding.logoFile` to the Blob URL via Settings UI |
| Letterhead font not available in Render WeasyPrint container | Medium | Low | Bundle Inter/Plus Jakarta Sans as `.woff2` files in `pdf-svc/static/fonts/`; use `@font-face` with local path |
| Golden-file pixel diff fails across OS (macOS dev vs Linux CI) | Medium | Low | Generate golden file on Linux via `docker run` locally before committing; pin `WeasyPrint` version in `requirements.txt` |
| ERPNext `Customer` API returns 403 if `india_compliance` sets mandatory GSTIN | Low | Medium | Set GSTIN as optional in ERPNext field config for B2C customers; test with both GSTIN-present and absent payloads |
| Settings UI CEO-only route accidentally accessible to accountant | Low | High | Unit test Edge Middleware with `role = accountant` token — assert 403 response |

---

## Demo Script — Friday 2026-05-29

1. Open Vercel preview URL → `/auth/signin` → enter `aditya@rapidcircuitry.com` → receive magic link → click → land on CEO dashboard stub.
2. Navigate to `/app/settings` → Banking section → change a sub-field (e.g., branch name) to a dummy value → Save → confirm success toast.
3. Open TablePlus or `psql` → `SELECT config_key, config_value_json, updated_by, updated_at FROM app_company_config ORDER BY updated_at DESC LIMIT 1` → show the override row.
4. Navigate to `/app/masters/customers` → New Customer → enter a real client name + valid GSTIN → observe place-of-supply auto-fill → Save → confirm ERPNext customer ID in success message.
5. Try entering an invalid GSTIN (e.g., `36INVALID`) → confirm inline field error appears without page reload or API call.
6. Navigate to `/app/masters/items` → New Item → enter "PCB Design Service", SAC `998314`, ₹50,000, GST 18%, BU `DESIGN` → Save.
7. Open Postman → `POST https://<render-url>/render` with body `{ "type": "letterhead_only", "pages": 2 }` → save response as PDF → open PDF → show: logo, RAPID CIRCUITRY wordmark in red, address, GSTIN, header on page 2, footer with "Page 1 of 2" / "Page 2 of 2".
8. Record Loom; paste link into `docs/demos/sprint-01.md`.
