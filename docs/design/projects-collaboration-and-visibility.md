# Projects: Collaboration & Visibility — Research-Backed Design 

**Status:** Proposed · **Date:** 2026-06-22 · **Author:** Engineering (via deep research + multi-persona analysis)

Three requested features for the projects module:

- **A. CEO/PM status nudge** — tag/assign employees on a project and nudge them to "update status."
- **B. Per-project Kanban** — a board for a project's tasks.
- **C. Client-facing project timeline** ("Gantt") — better visibility for clients in the portal. 

This design is grounded in (1) **deep external research** across OSS repos, library docs, and practitioner forums, and (2) **four user-persona simulations** (CEO, PM, Engineer/IC, external Client). Citations are inline; the raw research lives in `docs/research/projects-features-research.md`.

---

## 0. Cross-cutting principles (what every persona agreed on)

1. **Reuse the rails we already have.** `notifyUsers()` (`lib/notify.ts`) already fans out in-app + web-push; the **CEO-approval → client-email** flow already exists (`completeTask` in `server/actions/tasks.ts`); the portal already renders a **custom RSC milestone timeline**. This is wiring, not invention.
2. **One source of truth.** A Kanban column must be a **projection of task `status`**, not a parallel field — otherwise "drag to Done" and "Mark Done" drift and the client-email gate breaks (PM persona; HackerNoon/Atlassian).
3. **The client wall is sacred.** Tasks, assignees, internal notes, the Kanban, "Rejected", and **all financials** (`billingAmount`, `billingMode`) must **never** reach the portal. Build the client view as a **purpose-built read-only projection**, never the internal object with fields blanked (Client persona; Birdview PSA).
4. **No surveillance.** No idle-time nags, no auto-pings on silence, no read-receipts surfaced to management. Nudges are **batched per recipient, rate-limited (24h), and actionable** (Engineer + PM + CEO personas).
5. **Mobile + accessibility are first-class, not drag-only.** A "Move to column" menu is the **primary** control; drag is a desktop enhancement (WCAG 2.2 SC 2.5.7 requires a single-pointer alternative; shop-floor reality).

---

## 1. Schema changes — one migration `0017`

`status` on `app_task` is a `varchar(32)` (not a PG enum), so **adding status values needs no enum migration** — only TS-type + UI updates.

`app_task` — additive columns:

| Column | Type | Purpose |
|---|---|---|
| `assignee_id` | `text` → `user(id)`, null | Single accountable owner (Feature A & B). |
| `due_date` | `timestamp`, null | Drives "overdue", sort, and stale logic. The #1 missing field (all personas). |
| `priority` | `varchar(8)` (`low`/`medium`/`high`/`urgent`), default `medium` | Ordering within a column. |
| `milestone_id` | `uuid` → `app_project_milestone(id)`, null | Group the board by milestone; roll up to `percentComplete`. |
| `position` | `double precision`, default `65536` | Card order within a column (fractional indexing — see §3). |
| `is_blocked` | `boolean`, default false | Blocked **flag/overlay**, not a column. |
| `blocked_reason` | `text`, null | Required when blocked. |
| `last_status_at` | `timestamp`, null | Last *status note* time — drives "stale (no update in N days)". A drag must **not** reset this. |
| `last_nudged_at` | `timestamp`, null | Nudge cooldown (24h) so two managers don't double-ping. |

New status values (varchar, no enum migration): **`in_progress`**, **`in_review`**. Authoritative lifecycle becomes: `open → in_progress → in_review → pending_approval → done`, with `rejected` (→ reopen) and a `is_blocked` overlay.

`app_project_milestone` — optional additive column for Feature C: `start_date` (`timestamp`, null). If absent, the timeline **derives** a milestone's start from the previous milestone's due date / the project `start_date` (Vikunja-style fallback). Project already has nullable `start_date`/`end_date`.

> Rollout: `0017` is **migration-first** (apply on the LAN via `pnpm db:migrate:erp`, then merge) because task reads `SELECT app_task.*`. Same discipline as `0016`. A tracking issue will be filed for the DBAs.

---

## 2. Feature A — Status nudge + assignee (Stage 1)

**Assignee.** Add a single `assignee_id` (one accountable owner; optional watchers deferred). Surfaced on every task card and in a new **cross-project "My Tasks"** view (most-wanted, currently missing — every persona).

**Nudge mechanics** (reuse `notifyUsers`):
- **Default action = "Nudge stale"** — one click pings every assignee who owns a card that is overdue or hasn't had a status note in N days (default 3 business days). **Batched per recipient**: one digest ("3 of your tasks need an update"), never one-ping-per-card (PM).
- **Per-card nudge** stays for the one-off.
- **Cooldown:** a card can't be nudged more than once / 24h (`last_nudged_at`); show "Nudged 2h ago" (CEO/PM).
- **Quiet hours:** suppress push outside work hours → roll into a morning digest.
- **Permissions:** PM + CEO only.
- **Actionable reply:** the nudge deep-links with quick-replies — **"On track" / "Blocked (reason)" / "Need more time (new date)" / "Done"**. A reply writes a 1-line **status note** (→ `app_project_update`, internal by default), stamps `last_status_at`, and **pings the requester back with the answer inline** (kills the WhatsApp loop).

**No surveillance:** no auto-nags on silence; "Blocked" is neutral routing, not a demerit; no read-receipts to managers.

---

## 3. Feature B — Per-project Kanban (Stage 2)

**Columns = status projection** (one source of truth): **Backlog · To Do · In Progress · In Review · Pending Approval · Done**, a **Rejected** lane, and **Blocked** as a card overlay (red ribbon + filter), not a column. Backlog/To Do/In Progress/In Review are sub-states of `open` (stored in status); Pending Approval/Done/Rejected are the real lifecycle states.

**The approval gate is honored on the board.** Moving a card into **Pending Approval / Done** routes through the *existing* `completeTask` (note + attachments + approval row + client email). Free movement is only among the `open` sub-columns. Non-CEO drop into Done → lands in **Pending Approval** (label it "waiting on CEO"); only CEO completes directly. The card never shows green "Done" pre-approval (CEO: that's the trust-killer). **"Rejected" → "Needs Changes"** with a **mandatory reason** + one-click **reopen** to In Progress (don't let it rot).

**Move-menu primary; drag is a desktop enhancement.** A per-card **"Move to column"** menu is the canonical control — it doubles as the **WCAG 2.2 SC 2.5.7** single-pointer alternative *and* the mobile/shop-floor control (gloves, horizontal-scroll-vs-drag conflict). On mobile, render a **single-column "my work" list** with a status menu, not a multi-column board.

**Library: `@dnd-kit/core` + `@dnd-kit/sortable`** for desktop drag — SSR-friendly, `KeyboardSensor` (space to lift, arrows, esc), `TouchSensor` with long-press activation, and customizable live-region announcements (use real card/column names). Chosen over `@hello-pangea/dnd` (heavier, less a11y control) and the deprecated `react-beautiful-dnd`.

**Card ordering: integer/float `position` with gaps + midpoint insertion** (Planka/Vikunja pattern): append = `last + 65536`; insert between = `(a + b) / 2`; rebalance a column only when the gap collapses below a small epsilon. A drag updates **one row**. (LexoRank/dense-renumber rejected as over/under-engineered respectively.)

**Optimistic UI:** the repo already has `@tanstack/react-query` + `zustand`; apply the move locally, fire the server action, reconcile on response (avoids the documented `useOptimistic`+`revalidatePath` flicker).

**Card fields:** assignee avatar, due date (overdue badge), priority, blocked ribbon, milestone group. **Filters/quick-chips:** Mine · Overdue · Blocked · Unassigned; **group by** milestone (default) or assignee. WIP limits = optional soft per-column cap (count badge + amber over limit), off by default — never hard-block.

---

## 4. Feature C — Client project timeline (Stage 3)

**Verdict from the research + Client persona: do NOT build a Gantt — build a calm, honest milestone timeline.** A full Gantt (bars, dependency arrows, task rows) reads as "your internal tool you forgot to hide" (Monday.com: a Gantt is for *people doing the work*; a milestone view is for *people overseeing value*). The portal already has the right base (custom RSC milestone list).

**Implementation: a custom SVG/CSS React Server Component — no library.** Every Gantt library evaluated (frappe-gantt, gantt-task-react, dhtmlx, SVAR, Bryntum, vis-timeline, planby, react-calendar-timeline, visx, google-charts) is either commercial, forces `'use client'`+hydration+bundle weight, ships its own CSS that fights Tailwind, has weak accessibility, or is abandoned. For our **read-only, single-`dueDate`, no-dependency** data, a custom Server Component:
- ships **0 KB client JS** (renders to static HTML/SVG on the server — the documented sweet spot for "charts as output");
- themes **perfectly** to our Tailwind tokens;
- gives **full a11y control** (`role="img"` + `<title>`/`<desc>` + a visually-hidden data table; status never conveyed by color alone — WCAG 1.4.1);
- matches the existing portal timeline pattern.

> One concrete pitfall to design around from day one: the **UTC date-only off-by-one bug** — do axis math on UTC timestamps, never `new Date('YYYY-MM-DD')` in local time; format with `Intl`.

**What the v1 must show (the four trust-makers):**
1. A top **status pill** in plain words + date: 🟢 On track · 🟡 Minor delay · 🔴 Delayed / needs your input (objective thresholds; never hide red — concealment is the trust-killer per Teamwork/Mastt).
2. **Honest slip**: "Expected Jul 8 *(was Jun 30, +8d)*" and an **overdue** state when `due_date < today` and not completed (Smartsheet baseline-vs-current pattern).
3. The **"why"** inline — surface the latest `app_project_update` linked to the next/blocked milestone.
4. A distinct **"needs your input / blocked-on-you"** state.

Plus project **% complete**, a **"next milestone + expected date"** highlight, and (delight) a single **"target ship date" with change history**. **Mobile:** status pill + next milestone above the fold; vertical timeline on phones, optional horizontal time-axis on desktop. **Privacy:** strip assignees, internal tasks, internal updates, and all financials in the client projection.

---

## 5. Staged delivery

| Stage | Scope | PR |
|---|---|---|
| **0** | Migration `0017` (additive) + schema | bundled into Stage 1 |
| **1** | Assignee + "Request update"/"Nudge stale" + quick-reply status note + **My Tasks** | build-gated draft |
| **2** | Kanban board (move-menu + dnd-kit, milestone grouping, filters, mobile list) | build-gated draft |
| **3** | Client project timeline (custom SVG/CSS RSC, status pill, honest slip, "why") | build-gated draft |

Each stage is independently shippable behind the migration. Stage 1 is the foundation (assignee + the fields the board and nudge both need).

---

## 6. Open decisions

1. **Custom per-project columns** (a `board_column` table) now, or **fixed status-columns** (recommended for v1 — the approval logic is status-coupled; custom columns are YAGNI at ~15 people).
2. **Web-push**: ship in-app nudges first (works today via the bell) and verify/extend push next? (Two research signals say the push path + VAPID are wired; one doubted — verify in code.)
3. **Milestone `start_date`** column for the timeline, or **derive** from neighbors (recommended: derive for v1).
4. **"My Tasks"** placement: a dashboard surface vs. a dedicated `/my-tasks` page.

---

## 7. Key sources

OSS data models (Plane, Vikunja, Redmine, Frappe/ERPNext, ProjectLibre, Planka, Wekan, Taiga, Kanboard); dnd-kit accessibility docs + WCAG 2.2 SC 2.5.7 (W3C); fractional-indexing (Planka `positioning.js`, Vikunja `task_position.go`); client-portal UX (Birdview PSA, Teamwork, Monday.com milestone charts, Smartsheet baselines, RAG status); accessible SVG (W3C, Smashing, CSS-Tricks); Next.js RSC zero-JS rendering. Full citations in `docs/research/projects-features-research.md`.
