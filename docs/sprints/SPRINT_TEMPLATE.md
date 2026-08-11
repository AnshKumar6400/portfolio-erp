# SPRINT_XX — Weeks N–N+1: [Theme]

| Field | Value |
|---|---|
| **Sprint** | XX |
| **Duration** | 2 weeks (YYYY-MM-DD → YYYY-MM-DD) |
| **Theme** | One-line description of the sprint's primary outcome |
| **Daily budget** | ~2 hrs Aditya + AI agents on parallelizable tracks |
| **Prev sprint** | [SPRINT_XX-1](SPRINT_XX-1.md) |
| **Next sprint** | [SPRINT_XX+1](SPRINT_XX+1.md) |
| **Key ADRs** | Link any ADRs governing decisions made this sprint |

---

## Goals

By end of week N+1, the following must be true:

- [ ] Goal 1 — specific, testable, user-visible outcome.
- [ ] Goal 2
- [ ] Goal 3

_Keep goals to 3–6 items. If you have more, split into two sprints._

---

## User Stories

### US-XX — [Story Title]

**As [role]**, I want [capability] so that [outcome].

**Acceptance criteria:**
- Criterion 1 — specific and verifiable; not "works correctly."
- Criterion 2 — includes the route/page, API endpoint, or UI element name.
- Criterion 3 — includes any Zod schema, audit log event, or ERPNext doctype involved.
- Criterion 4 — includes the error/failure case behaviour.

### US-XX+1 — [Story Title]

**As [role]**, I want [capability] so that [outcome].

**Acceptance criteria:**
- ...

_Aim for 3–6 user stories per 2-week sprint at 2 hrs/day velocity._

---

## Per-Day Breakdown

### Week N

| Day | Date | Aditya (~30 min) | AI agents |
|---|---|---|---|
| Mon | YYYY-MM-DD | Manual task or review | Agent track 1 |
| Tue | YYYY-MM-DD | Manual task or review | Agent track 2 |
| Wed | YYYY-MM-DD | Manual task or review | Agent track 3 |
| Thu | YYYY-MM-DD | Manual task or review | Agent track 4 |
| Fri | YYYY-MM-DD | Manual task or review — no prod deploy | Agent track 5 |

### Week N+1

| Day | Date | Aditya (~30 min) | AI agents |
|---|---|---|---|
| Mon | YYYY-MM-DD | UAT / review session | Bug fixes |
| Tue | YYYY-MM-DD | UAT / review session | Bug fixes |
| Wed | YYYY-MM-DD | — | Integration + E2E tests |
| Thu | YYYY-MM-DD | — | Final fixes; production deploy if ready |
| Fri | YYYY-MM-DD | Self-demo; record Loom | No new features — bugs only |

_No production deploy on Fridays. If Thursday deploy is blocked, defer to the following Monday._

---

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| [Risk description] | High / Medium / Low | High / Medium / Low | Specific mitigation action |

---

## Definition of Done

- [ ] All user story acceptance criteria met and manually verified.
- [ ] `pnpm -r run test` passes (unit + integration).
- [ ] `pnpm -r run lint` — zero Biome errors.
- [ ] Playwright E2E test covers the primary happy path for each user story.
- [ ] No new Sentry errors introduced by this sprint's code.
- [ ] `app_audit_log` events written for all state transitions introduced this sprint.
- [ ] Relevant ADR written or updated if a new architectural decision was made.
- [ ] Loom demo recorded and linked in `docs/demos/sprint-XX.md`.
- [ ] Next sprint's goals drafted.

---

## Demo Script — Friday YYYY-MM-DD

_Write this before the sprint starts, not after. If you cannot write a concrete demo script, the goals are not specific enough._

1. Step 1 — specific UI action.
2. Step 2 — what to show or verify.
3. Step 3 — show an error or edge case handled correctly.
4. Step 4 — show the `app_audit_log` entry for the primary action.
5. Record Loom; paste link in `docs/demos/sprint-XX.md`.

---

## Blockers

_None at sprint start. Update here if any arise._

---

## Notes for Next Sprint

_Fill in at sprint end: what changed, what was deferred, what the next sprint must pick up first._
