# Client Project Transparency Portal — Build Plan + Open-Source Stack

**Prepared:** 2026-06-20 · **Method:** 8-angle deep research, each library verified against GitHub/npm/official docs.
**Status:** PROPOSAL — nothing built yet. Pick the stack + phases you want.

---

## 1. The idea, and why it fits

Clients log into the existing portal and **always see live project status** (phases, % complete, milestones), get **alerted when a milestone is reached** (email + web push + in-app), and can **preview deliverables in-browser** — PCB Gerbers, 3D CAD (STEP/STL), schematics, PDFs — then download the source files via secure, audited links. Goal: fewer status calls, more trust.

**You're ~60% scaffolded already:**
- Data model bones exist (DB-only today): `app_project`, `app_project_milestone`, `app_bom_version`/`app_bom_line`, `app_time_entry`, `app_expense`.
- A working **client portal** (`/portal/customer`) with email-matched access.
- **web-push (VAPID)** + **nodemailer** + an `app_notification` table — the alert plumbing.
- The **HMAC signed-link / doc-action** pattern (already powers "Accept/Pay" emails) extends directly to "milestone reached → preview" links.
- ERPNext has a Projects module, but per your decision the **PM core is built natively in Next.js** — so this is mostly: PM UI on existing tables → milestone state machine → portal views → file viewers + secure delivery.

The genuinely new, specialized work is the **in-browser engineering-file viewers** and the **secure per-client file pipeline**.

---

## 2. Recommended OSS stack (primary + fallback per capability)

> License note for your model (privately-hosted SaaS, not redistributed): **MIT/Apache/BSD = zero friction. LGPL = fine if consumed unmodified / as a separate component (flagged where it appears). GPL = avoid in shipped frontend. AGPL = avoid embedding (network-copyleft).**

| Capability | Primary pick | License | Maint. (2026) | Fallback | Effort |
|---|---|---|---|---|---|
| **Gantt / timeline** | **frappe-gantt** | MIT | Feb 2026 ✅ | dhtmlx-gantt v10 **Community** (MIT, but verify PRO-gated features) | M |
| **Kanban / drag-drop** | **dnd-kit** (`@dnd-kit/react` for React 19) | MIT | Jun 2026 ✅ | pragmatic-drag-and-drop (Apache-2.0) | M |
| **Milestone / %-complete widgets** | **shadcn/ui + Tailwind** (build it) | MIT | — | (none needed) | S |
| **PDF / schematic viewer** | **react-pdf** (wojtekmaj) | MIT | Feb 2026 ✅ | EmbedPDF (MIT) | S–M |
| **PDF markup / annotations** | **react-pdf-highlighter-plus** | MIT | Apr 2026 ✅ | react-pdf-highlighter | M |
| **PCB Gerber/Excellon viewer** | **tracespace v4** (`pcb-stackup`+`gerber-to-svg`) | MIT | *frozen @2022* ⚠️ | wasm-gerber-renderer (MIT, new/unproven) | S–M |
| **Native KiCad files** | **KiCanvas** (`<kicanvas-embed>`) | MIT | active *alpha* ⚠️ | (none) | M |
| **3D STEP/STL/GLTF — turnkey** | **Online3DViewer** (`online-3d-viewer`) | MIT (uses LGPL occt WASM) | Dec 2025 ✅ | three.js + model-viewer | M |
| **3D — perf path** | **server STEP→GLB** (occt-import-js → glTF-Transform/Draco) + `<model-viewer>` (Apache-2.0) | LGPL-2.1 (occt) ⚠️ | three.js GLTFLoader (MIT) | M–L |
| **Large-file upload** | **Uppy** + **tus** (resumable) | MIT | active ✅ | react-dropzone (simple) | M |
| **Secure per-client delivery** | **jose** JWT gate + `auth()` + audit → short-lived Supabase signed URL | MIT | Apr 2026 ✅ | S3/R2 presigned (302 redirect) | M |
| **Notifications** | **thin layer** over existing web-push + nodemailer + `app_notification` | — | — | Novu (MIT core, self-host) | S–M |
| **Data-model reference** | **Plane** (Projects→Work Items→Cycles→Modules) — *borrow, don't embed (AGPL)* | AGPL-3.0 | active | OpenProject (GPL) | — |
| **Portal-share concept** | **OpenProject "share to external viewer"** + **Vikunja link-share token** — *copy the pattern* | GPL / AGPL | active | Taiga public project | — |

**AVOID (verified traps):** `@react-pdf-viewer` (commercial + repo archived Mar 2026, often mislabeled "MIT") · `gantt-task-react` (abandoned, React 18) · **SVAR/wx-react-gantt free build** (GPL-3.0) · `assimp` for STEP input (it does **not** parse mechanical CAD STEP) · embedding any AGPL PM app (Plane/Taiga/Leantime/Vikunja) into your codebase.

---

## 3. Two architecture decisions that shape the build

### Decision A — 3D viewer: turnkey vs. server-convert
- **Turnkey (Online3DViewer):** renders STEP/STL/IGES/GLTF **directly in the browser** (bundles OpenCASCADE WASM). Fastest to ship; **but** heavy per-view CPU, multi-MB WASM downloaded per client (from jsDelivr CDN by default — a CSP/air-gap consideration), no cheap cached preview.
- **Server-convert (recommended for scale):** on upload, **convert STEP→Draco-GLB once** (occt-import-js in Node → glTF-Transform), store the original STEP **and** a small GLB; preview the GLB with the lightweight `<model-viewer>`/three.js (no WASM shipped to clients), keep STEP as the audited download. More infra (a background job/sidecar), much better client UX at volume.
- **My call:** Start **turnkey** for an MVP, move STEP→GLB **server-side** once 3D usage is real. The viewer swap is small if you store GLB.

### Decision B — Notifications: thin layer vs. Novu
- **Thin layer (recommended):** you already own the two hard channels (SMTP + VAPID). Add a `notify(recipient, event)` fan-out (writes `app_notification`, sends email + push, per-channel try/catch) + a React bell/inbox (shadcn Popover + poll/SSE). Effort **S–M**, zero new infra.
- **Novu:** only OSS self-hostable multi-channel platform with a drop-in `<Inbox/>`, **but** needs **MongoDB + Redis + MinIO** and you'd migrate off nodemailer/web-push into its provider model. Worth it only if you later add **Slack/Teams/WhatsApp/SMS** and want non-devs editing workflows.
- **My call:** **Thin layer now.** Revisit Novu if channel count explodes.

---

## 4. How it slots into the codebase

- **PM core (native):** flesh out `app_project` + `app_project_milestone` into a phase/milestone state machine with `percent_complete`; add a `deliverable` table (`id, project_id, milestone_id, client_id, kind[gerber|step|pdf|kicad|glb], storage_path, preview_path, status, created_at`). Borrow Plane's vocabulary (Project → Work Item → **Module**≈phase/milestone).
- **Client portal views:** extend `/portal/customer` with a project timeline (frappe-gantt or a simple shadcn milestone rail), a deliverables list, and per-file viewer routes (all **client components**, `ssr:false` — every viewer here is browser-only).
- **Milestone alert flow:** milestone transition → `notify()` fan-out (email + push + in-app) + a signed deep-link to the portal (reuse `doc-action-token` pattern).
- **Secure file pipeline (Pattern A, recommended):** portal route runs `auth()` **and** verifies a scoped ~5-min `jose` JWT (aud=`download`, clientId+deliverableId), confirms ownership via RLS-backed `deliverable` row, **writes a `download_audit` row**, then 302-redirects to a freshly minted **short-lived Supabase signed URL**. (Raw signed URLs are bearer credentials — RLS protects *issuance*, not *use*, and can't be revoked or audited once handed out, so always gate through the app.)
- **Big files:** upload **browser→storage directly** via **Uppy 5.x + `@uppy/tus`** against **Supabase's native resumable endpoint** (no upload server to run, 6 MB chunks, files up to 50 GB) — never through a Vercel function (4.5 MB body limit). Download via signed-URL redirect (S3/R2/Supabase serve `206` range requests for resumable, seekable transfers).
- **⚠️ Identity caveat (Auth.js + Supabase):** Supabase RLS `auth.uid()` assumes a *Supabase-issued* JWT, but **Auth.js v5 is your IdP**, so `auth.uid()` won't auto-populate. Simplest path: **authorize in the Next.js route with the service-role key + explicit ownership queries** (recommended), or bridge identities by minting a Supabase-signed JWT carrying the user id. RLS then becomes defense-in-depth, not the sole gate.
- **Data-room reference:** **Papermark** (Next.js/TS, same stack) implements exactly this feature set — expiring/password/email-gated links, per-viewer **dynamic watermarking**, page-view analytics, audit trails. It's **AGPL-3.0 core + commercial `/ee`**, so **borrow the architecture** (a `link` record decoupled from the document carrying `expiresAt`/`password`/`allowList`; a per-viewer watermark overlay; a view-event table) — don't fork/host its code. Permissive-license alternative to crib from: **Pingvin Share** (BSD-2-Clause).

---

## 5. Suggested phased build

| Phase | Deliverable | Stack | Effort |
|---|---|---|---|
| **P1 — PM core + portal status** | Projects/phases/milestones UI (internal) + read-only client timeline + %-complete | frappe-gantt, shadcn, existing tables | M |
| **P2 — Milestone alerts** | Milestone state machine → email + web push + in-app bell; signed portal deep-links | thin notify layer (existing web-push/nodemailer), shadcn inbox | S–M |
| **P3 — Secure deliverables** | Upload (Uppy/tus) + `deliverable` table + RLS + jose-gated audited download | Uppy, tus, jose, Supabase Storage | M |
| **P4 — Viewers** | In-browser preview: PDF, Gerber, 3D (turnkey) | react-pdf, tracespace, Online3DViewer | M–L |
| **P5 — Polish** | KiCad native view, PDF markup, server STEP→GLB pipeline, watermarking, download analytics | KiCanvas, react-pdf-highlighter-plus, occt server job | L |

---

## 6. Licensing flags to keep in view

- **occt-import-js / OpenCASCADE = LGPL-2.1 (OCCT has an exception clause).** Fine for closed-source SaaS if shipped as an unmodified/replaceable WASM component; have counsel confirm if you statically embed/modify it.
- **tracespace, KiCanvas, frappe-gantt, dnd-kit, react-pdf, Online3DViewer, jose, Uppy/tus = MIT** · **model-viewer, pragmatic-dnd = Apache-2.0** — all clean.
- **Reference PM apps (Plane/Taiga/Leantime/Vikunja) = AGPL; OpenProject = GPL** — **borrow data-model/UX concepts only; never fork/embed** (network-copyleft risk to your ERP).
- Re-verify any "Community/MIT" edition (esp. **dhtmlx-gantt v10**) at install time — vendors gate features behind PRO.

---

## 7. Effort at a glance

- **Smallest viable client portal (P1+P2):** internal PM + client status timeline + milestone alerts — reuses everything you already have. **M.**
- **Full deliverable preview + secure delivery (P3+P4):** the differentiator clients will love. **M–L**, mostly the viewers + file pipeline.
- **No new paid services required.** Optional infra only if you choose Novu (Mongo/Redis) or a STEP→GLB conversion sidecar.

---

*Tell me which phases/picks to build (or "go with the recommended stack") and your calls on Decision A (3D) and Decision B (notifications), and I'll implement on `claude/hopeful-goodall-5o5c4i`.*
