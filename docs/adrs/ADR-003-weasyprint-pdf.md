# ADR-003 — WeasyPrint for Invoice/Letterhead PDFs

| Field | Value |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-05-09 |
| **Deciders** | Aditya Chilka (CEO) |
| **Links** | [development-plan.md §8](../development-plan.md) · [SPRINT_01](../sprints/SPRINT_01.md) · [SPRINT_02](../sprints/SPRINT_02.md) · [deploy-process runbook](../runbooks/deploy-process.md) |

---

## Context

Every document type — Tax Invoice, Proforma, Quotation, PO, Delivery Challan, Credit Note, Export Invoice — must render on a consistent Caropet letterhead with:

- Pixel-accurate brand header (logo, RAPID CIRCUITRY wordmark, address, GSTIN, CIN).
- Multi-page table layout that repeats the header on every page and correctly breaks across pages.
- IRN QR code (signed, from NIC IRP) embedded as an image once e-invoicing is active.
- Amount in words (Indian numbering: lakhs/crores).
- Bank details section (conditionally shown per doc type).
- `@page` margin boxes for page numbering ("Page 1 of N").

This requires a PDF engine that correctly implements **CSS Paged Media** (W3C spec for `@page`, page break control, running headers/footers). The engine runs server-side as a background job; output is stored in Vercel Blob. PDFs are not generated in the browser.

---

## Decision

Use **WeasyPrint** (Python library) running inside a **FastAPI microservice** (`apps/pdf-svc`). Templates are authored in HTML/CSS (Jinja2). The service is deployed on Render or Fly.io as an always-on instance.

---

## Rationale

**CSS Paged Media support is the deciding factor.**

Multi-page invoices with a letterhead repeating on every page, `page-break-avoid` on the totals row, and `@page` margin boxes for "Page N of M" require proper implementation of CSS `@page`, `page-break-inside: avoid`, `position: running()`, and margin-box content. Only WeasyPrint and Prince (commercial) implement this spec correctly in the open-source space.

**WeasyPrint specifics:**
- Handles `@page` margin boxes natively — running letterhead header on every page without JavaScript tricks or manual coordinate calculation.
- `page-break-inside: avoid` on table rows works correctly; Puppeteer's headless Chromium does not reliably respect this for table rows across all versions tested.
- Pure Python — runs in the same FastAPI process, no separate browser binary, no sandbox configuration issues on cloud.
- HTML/CSS templates are maintainable by anyone who knows CSS, reviewable by a designer without React knowledge.
- Output is byte-for-byte deterministic for the same input — critical for content-hash caching in Vercel Blob and for golden-file PDF regression tests.

**Microservice isolation rationale:**
- WeasyPrint depends on system libraries (Cairo, Pango, GLib) and system fonts. Bundling it into the Next.js Vercel deployment is impractical (binary deps, 250 MB+ layer, Vercel's 250 MB function size limit).
- A separate FastAPI service on Render (512 MB plan, ~₹800/mo) is clean and independently deployable.
- The service exposes a single internal endpoint: `POST /render` → returns `application/pdf`. It is not publicly routed; all calls originate from Next.js server-side.

---

## Consequences

**Positive**
- Pixel-accurate letterhead across all document types from a single HTML/CSS template set.
- Jinja2 templates are version-controlled; diffs are human-readable.
- Golden PDF regression tests (`pdf2image` + `Pillow` pixel diff) catch layout regressions automatically.
- Deterministic output enables content-hash caching: the same invoice data always produces the same PDF bytes, so Vercel Blob serves the cached copy on repeat fetches.

**Negative / Risks**
- Additional deploy target (Render/Fly.io) adds an ops surface; mitigated by [deploy-process runbook](../runbooks/deploy-process.md) and [rollback runbook](../runbooks/rollback.md).
- WeasyPrint does not support JavaScript in templates — all data must be pre-rendered server-side. This is a security feature, not a limitation, for financial documents.
- CSS support is approximately 2020-level; modern features like container queries are unavailable. Invoice templates do not need them.
- Cold start on a free Render tier is ~800 ms; mitigated by keeping `pdf-svc` on a paid always-on instance.

---

## Alternatives Considered

| Option | Why rejected |
|---|---|
| **react-pdf** (`@react-pdf/renderer`) | Custom PDF DSL (not CSS); `@page` margin boxes unsupported; multi-page headers require manual layout code; harder to regression-test visually |
| **Puppeteer / headless Chromium** | `page-break-inside` on table rows unreliable; 200 MB+ Chrome binary; cold starts 2–4 s on Lambda; `--no-sandbox` flag required on most cloud (security concern) |
| **Carbone.io** | DOCX/ODT template engine, not a CSS PDF renderer; IRN QR injection awkward; output quality inferior for print-ready PDFs |
| **Prince XML** | Best CSS Paged Media support of all options; commercial license ~$500+/year per server; unjustifiable for an internal tool at this stage |
| **PDFKit (Node.js)** | Programmatic coordinate-based API; no CSS; letterhead layout requires manual math; unmaintainable for non-engineers |
