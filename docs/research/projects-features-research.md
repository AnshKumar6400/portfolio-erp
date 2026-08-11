# Research Appendix — Projects Collaboration & Visibility

Cited findings backing `docs/design/projects-collaboration-and-visibility.md`. Gathered via deep web research across OSS repos, library docs, and practitioner forums, plus four user-persona simulations. (Several vendor/marketing domains returned HTTP 403 to direct fetch; those claims are from search-engine extracts of the exact cited URLs.)

## A. Kanban — drag-and-drop libraries

- **`@dnd-kit/core` + `@dnd-kit/sortable`** — recommended. SSR-friendly, modular, accessible: `KeyboardSensor` (space/enter to lift, arrows to move 25px, esc to cancel), `TouchSensor` with `activationConstraint` long-press delay, and customizable live-region `announcements` / `screenReaderInstructions` (use real titles, not IDs). Docs: https://docs.dndkit.com/guides/accessibility
- `@hello-pangea/dnd` (maintained `react-beautiful-dnd` fork) — good but heavier, less a11y control. `react-beautiful-dnd` — **deprecated**. Atlassian `pragmatic-drag-and-drop` — powerful, lower-level.

## B. Kanban — card ordering (OSS-verified)

- **Plane** — `sort_order` FloatField (default 65535), append `+10000`. `apps/api/plane/db/models/issue.py`
- **Planka** — `position` number, `POSITION_GAP = 65536`, **midpoint** `prev + (next - prev)/2`, full-renumber helper on sort. `client/src/selectors/positioning.js`
- **Vikunja** — `Position float64`, rebalance when spacing `< 0.01` by spreading over `2^32`. `pkg/models/task_position.go`
- **Kanboard** — dense integer 1..N, renumber-everything per move (rejected: O(N) writes). **Taiga** — `kanban_order` BigInteger (microsecond-timestamp default). **Focalboard** — `cardOrder: string[]` array on the view block.
- **Conclusion:** numeric `position` + gap + midpoint insertion + occasional rebalance (Planka/Vikunja). A move writes one row.

## C. Kanban — data model & WIP

- **Column == status vs separate column table.** Mature tools decouple (Jira maps many statuses → few columns) for flexibility; but for an **approval-coupled** lifecycle a status projection avoids drift. We choose status-as-column for v1. Sources: https://hackernoon.com/how-to-design-a-kanban-board , https://support.atlassian.com/jira-software-cloud/docs/configure-columns/
- **WIP limits:** soft per-column max, count badge + color warning, never hard-block. https://www.atlassian.com/agile/kanban/wip-limits , https://businessmap.io/kanban-resources/getting-started/what-is-wip

## D. Mobile DnD & accessibility (decisive)

- Touch DnD has **intent ambiguity** (scroll vs drag start identically); mitigations = long-press activation + edge auto-scroll. Better: a **"Move to" menu** (NN/g: Gmail's mobile pattern "creates fewer avenues for mistakes"). https://www.nngroup.com/articles/drag-drop/
- **WCAG 2.2 SC 2.5.7 (Dragging Movements, AA):** any drag function needs a **single-pointer alternative**; keyboard is *not* a sufficient substitute. The move-menu satisfies it. https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements , technique G219: https://www.w3.org/WAI/WCAG22/Techniques/general/G219.html

## E. Optimistic UI (Next.js)

- `useOptimistic` + `revalidatePath` has documented flicker/reversion pitfalls for rapid moves; prefer **local state + React Query** (already in the repo) and reconcile on server response.

## F. Client-facing timeline — UX

- Clients want **clarity + reassurance, not detail**: status at a glance, what's next, what's expected of them. Hide costs/effort/internal notes/assignees/raw dependencies/half-baked deliverables. Birdview PSA: https://birdviewpsa.com/blog/client-vs-internal-visibility/ ; Teamwork: https://www.teamwork.com/blog/project-tracking-for-agencies/
- **Milestone strip > full Gantt** for non-expert clients ("a Gantt is for the people doing the work; a milestone chart is for people overseeing the value"). Monday.com: https://monday.com/blog/project-management/milestone-chart/
- **Honest delay signaling:** lead with RAG status + objective thresholds + plain-language reason; **never hide red** (concealment destroys trust). Show **baseline vs current** ("Days behind / On schedule"). Teamwork; Deltek https://www.deltek.com/en/blog/rag-status ; Smartsheet baselines https://help.smartsheet.com/articles/2482093-baselines
- **Mobile:** vertical stacked list on phones, horizontal timeline only on larger screens. **True read-only** access (not editable guest). PDF export with client-filtered fields (TeamGantt/Smartsheet).

## G. Gantt libraries evaluated — why we go custom

| Library | License | Verdict for a read-only, RSC, Tailwind, accessible client view |
|---|---|---|
| frappe-gantt | MIT, active | Vanilla JS → `'use client'`; CSS-var theming (good); **no native milestone diamond**, no a11y, no types |
| gantt-task-react | MIT, **abandoned** (2022), React^18 | Native milestone type + TS, but React-19 peer conflict; use `@wamra` fork if at all |
| dhtmlx-gantt | MIT engine; **React wrapper paid** | Best a11y; heavy (~6MB unpacked); CSS-override theming |
| SVAR react-gantt | MIT (`@svar-ui/react-gantt`) | CSS-var theming (good); weak a11y; young; ~6× lighter than dhtmlx |
| Bryntum | **Commercial** ($900+/dev) | Polished, strong a11y, native everything; cost + ~1MB bundle; overkill |
| vis-timeline | Apache/MIT | No official React wrapper; **no a11y**; drags in Moment.js |
| visx | MIT, active | Build-your-own primitives; great theming + a11y *if you build it* |
| react-google-charts | MIT wrapper | Loads Google's remote JS (CSP/privacy/no-SSR); poor responsive/a11y |
| planby / react-calendar-timeline | proprietary / MIT-beta | EPG grids, not Gantts; a11y/theming gaps |

- **Custom SVG/CSS Server Component** wins for our data: 0 KB client JS (RSC), perfect Tailwind theming, full a11y control (`role="img"` + `<title>`/`<desc>` + hidden data table), matches existing portal pattern. Effort is hours (progress bar + positioned markers), since the "Gantt is hard" warnings target interactivity/scale/virtualization we don't need. Accessible-SVG pattern: https://www.w3.org/wiki/SVG_Accessibility/ARIA_roles_for_charts , https://css-tricks.com/accessible-svgs/ ; RSC zero-JS: https://nextjs.org/docs/app/getting-started/server-and-client-components
- **Pitfall:** UTC date-only off-by-one — parse calendar dates in UTC, format with `Intl`. https://dev.to/zachgoll/a-complete-guide-to-javascript-dates-and-why-your-date-is-off-by-1-day-fi1

## H. OSS project-timeline data models

- Convergent minimal shape (Redmine, Frappe/ERPNext, ProjectLibre, Plane, Vikunja): `{ id, name, start_date, end_date, progress(0-100), is_milestone(bool), depends_on(ids) }`. frappe-gantt's `{id,name,start,end,progress,dependencies,custom_class}` is the de-facto standard. For a **client read-only** view: drop dependency types/lag, drop duration scheduling, simplify progress to one 0–100 number, milestones = zero-duration `is_milestone`, and use end→due→derived fallbacks for missing dates.

## I. Persona signals (CEO · PM · Engineer · Client)

- **CEO:** roll-up of pending-approval/overdue/stale/blocked across projects; batch-approve with email preview; weekly digest; keep approval-on-Done; "Pending Approval" is *the CEO's* queue; client portal must stay walled.
- **PM:** column == status (no drift); add Backlog + In Review + Blocked overlay; due_date/priority/milestone link/position; "Nudge stale" batched as default; group-by milestone → roll up `percentComplete`.
- **Engineer (IC):** mobile drag is impractical (gloves/scroll conflict) → tap-the-pill menu + "my work" list; nudges must be helpful not naggy (rate-limit, no idle-surveillance, 1-tap "still on it"); move state instantly, collect completion note for the *email/approval*, not the move; rename "Rejected" → "Needs Changes" with a real reason; **"My Tasks" cross-project view** most-wanted.
- **Client:** not a Gantt — an honest milestone timeline; on-track/slipping pill; show slips honestly ("was Jun 30, +8d"); flag "needs your input"; never show people/costs/internal tasks; delight = target-ship-date-with-history + completed milestones linking to the existing 3D/PCB viewers.
