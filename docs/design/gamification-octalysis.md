# Gamification strategy — keeping the ERP alive & transparent

> Goal: every employee keeps their slice of the ERP **fresh, truthful, and complete** —
> tasks updated, time logged, milestones moved, invoices/expenses filed — so operations
> are transparent in real time, and people feel **recognised and rewarded** for doing it.
>
> Framework: **Octalysis** (Yu-kai Chou's 8 Core Drives) as the design lens, grounded in
> **Self-Determination Theory** (autonomy / competence / relatedness), and deliberately
> guarded against the well-documented failure modes (Goodhart's Law, the overjustification
> effect, leaderboard demotivation, dark patterns).

---

## 0. The one principle that makes this work (or fail)

**Reward the system observing real work — never self-reported scores.**

The objective is *transparency*. If we pay points for "an update" without tying them to
truthful, verifiable state, we get **Goodhart's Law**: *"when a measure becomes a target it
ceases to be a good measure"* — people will spam status notes, log round-number hours, and
mark milestones done to farm points. That destroys the very transparency we wanted.

So the entire economy is **event-sourced**: points are derived from actions the ERP already
records (`app_audit_log`, status transitions, `last_status_at`, time entries, invoice/expense
submission, payment receipt). Employees don't "play the points game" — they do their job, and
the points are a *truthful reflection* of having kept their data alive. This single choice is
what separates motivating transparency from manufacturing noise.

Three corollaries, applied everywhere below:
- **Freshness decays.** A milestone marked "done" that's later reopened claws back its points.
  An update that turns out false (rejected expense, bounced invoice) doesn't pay.
- **Reward outcomes, not motion.** Bias points toward *closed loops* (invoice raised → paid,
  task done → not reopened, milestone done → deliverable shipped), which are hard to fake.
- **Protect intrinsic motivation.** Per the overjustification research, over-rewarding
  already-motivated people can *demotivate* them ("I'm a guinea pig responding to stimuli").
  Keep extrinsic rewards light, social, and meaning-led — not the main event.

---

## 1. The frameworks (what we're actually using)

### Octalysis — 8 Core Drives
A good system doesn't need all eight; it should **excel at the ones it uses**. The drives,
split **left-brain** (logic, ownership, calculation) vs **right-brain** (creativity, social,
emotion), and **White Hat** (feel powerful/proud) vs **Black Hat** (feel anxious/obsessed):

| # | Core Drive | Hat | Brain |
|---|---|---|---|
| 1 | **Epic Meaning & Calling** — part of something bigger | White | — |
| 2 | **Development & Accomplishment** — progress, mastery, levels | White | Left |
| 3 | **Empowerment of Creativity & Feedback** — agency + instant feedback | White | Right |
| 4 | **Ownership & Possession** — "my streak", "my score", "my profile" | — | Left |
| 5 | **Social Influence & Relatedness** — team, recognition, mentorship | — | Right |
| 6 | **Scarcity & Impatience** — wanting what you can't have yet | Black | Left |
| 7 | **Unpredictability & Curiosity** — surprise, variable reward | Black | Right |
| 8 | **Loss & Avoidance** — don't lose the streak / the standing | Black | — |

**Our balance: ~75% White Hat.** White-hat drives (meaning, accomplishment, empowerment,
social) build a satisfying, sustainable experience. Black-hat drives (scarcity, surprise,
loss) are *engagement accelerants* but leave people anxious if over-used — we apply them in
small, ethical doses (a streak you don't want to break, an occasional surprise bonus), never
as coercion.

### Self-Determination Theory (the "why" under Octalysis)
Sustainable motivation needs three needs met:
- **Autonomy** — it's *my* choice how/when I keep my data fresh (no forced clicks).
- **Competence** — visible progress and "you're getting better" feedback (levels, streaks).
- **Relatedness** — my updates help my *team* look good and stay unblocked (social, not solo).

Gamification reliably boosts **autonomy** and **relatedness**; its effect on **competence** is
weak unless feedback is genuinely skill-building — so we lean on *team* and *meaning*, and make
feedback concrete ("you unblocked 3 teammates this week"), not just numeric.

### The guardrail literature
- **Goodhart's Law** → event-source everything; reward closed loops; decay/claw-back.
- **Overjustification effect** → keep rewards light; never gate pay/promotion on points.
- **Dark patterns** → no manipulation, no fake urgency, no public shaming; everything opt-in
  to share, transparent in how it's earned.

---

## 2. The 8 Core Drives → concrete mechanics in *this* ERP

| Drive | What it looks like here | Hooks in the data model |
|---|---|---|
| **1. Epic Meaning** | A live company **"Pulse"** on the dashboard: "Caropet shipped 4 milestones, collected ₹X, and 0 stale tasks this week." Individual contributions visibly roll up into the company story. | `app_project_update`, milestone completions, `app_customer_payment` |
| **2. Development & Accomplishment** | **XP & levels** per person; **progress bars** for project/data completeness; "Trial balance ties ✓" style green-checks for *your* area being fully up to date. | event ledger → XP; project/milestone %; the existing "balanced" badges |
| **3. Empowerment & Feedback** | **Instant** feedback on every update (a toast + XP), and *meaningful* feedback ("this update unblocked 2 teammates"). Freedom to update in any order. | server-action responses, `app_task.assignee_id` dependencies |
| **4. Ownership** | A personal **profile**: my level, my streak, my badges, my "transparency score". It's *mine* and accrues — loss-averse by design (drive 8). | `app_points_event`, `app_achievement` |
| **5. Social Influence & Relatedness** | **Team** leaderboards (not cutthroat individual ranks), **kudos/shout-outs**, "most-helpful updater", manager celebration of streaks. Relatedness is the strongest lever for adoption. | roles, teams, `app_audit_log` actor graph |
| **6. Scarcity** | Time-boxed **weekly quests** ("Close the loop: file all of last week's expenses by Friday"), limited **seasonal badges** that can't be earned later. | scheduled quest windows |
| **7. Unpredictability** | Occasional **surprise bonus** XP ("⚡ Fresh-data Friday: double XP for updating before noon"), mystery badge reveals. Variable reward sustains streaks. | randomised bonus windows (server-controlled) |
| **8. Loss & Avoidance** | **Streaks** ("12-day update streak — don't break it"), **freshness decay** (your "kept-current" standing slips if data goes stale), gentle "your milestone is going stale" nudges. | `app_task.last_status_at`, staleness windows |

---

## 3. The behaviour economy — what we reward (and how we stop gaming)

Map of **transparency behaviours → points**, biased toward closed loops. Values are
illustrative starting points (tune after Phase 0 telemetry).

| Behaviour (observed event) | Base XP | Anti-gaming rule |
|---|---|---|
| Log time on the day it happened | 5 | Cap per day; same-day only; no XP for back-filled bulk dumps |
| Move a task forward with a real status note | 8 | Only on genuine status change or `last_status_at` advance; **drag/reorder pays 0** (the schema already separates these); rate-limited |
| Keep an assigned task **non-stale** all week | 15 | Paid weekly per task that never went stale — rewards *steady* freshness, not frantic edits |
| Complete a milestone | 30 | **Clawed back** if reopened within N days; partial if late |
| Post a project update / status report | 12 | One paid update per project per day |
| File an expense with a valid receipt | 10 | **Not paid until approved**; rejected = 0 (kills fake filings) |
| Raise an invoice | 15 | Bonus when it gets **paid** (closed loop) |
| Reconcile / upload a required artifact (e.g. GST ledger, bank statement) | 20 | Paid on successful parse/match only |
| Unblock a teammate (your update clears their dependency) | 10 | Detected from the task dependency graph — pure relatedness |

**Structural defences against Goodhart (all active):**
1. **Event-sourced & append-only** — `app_points_event` records *why* each point was awarded,
   linked to the source row. Fully auditable; nothing is hand-entered.
2. **Decay & claw-back** — reversing the underlying truth reverses the points.
3. **Diminishing returns / caps** — the 6th status note of the day is worth ~0; you can't farm.
4. **Outcome weighting** — closed loops (paid, shipped, approved) pay more than openings.
5. **Quality gate** — approvals/validations gate the reward, so volume ≠ score.
6. **No money/promotion coupling** — points feed *recognition*, never directly comp (protects
   intrinsic motivation and removes the incentive to cheat).

---

## 4. Mechanics catalogue (the visible layer)

- **Transparency Score (the headline metric).** Per person and per team: *what % of your owned
  records are current, complete, and truthful right now.* Computed, not earned — it's the honest
  mirror. (e.g. owned tasks not stale + time logged for the period + expenses filed + your
  projects' data complete.) This is the number ops cares about; XP/badges are the motivation
  wrapper around moving it up.
- **XP & Levels.** Lifetime XP → levels with names that mean something at Caropet (e.g.
  Contributor → Operator → Driver → Captain). Slow, steady, ownership-driven.
- **Streaks.** "Daily update streak" and "weekly all-fresh streak", driven by `last_status_at`
  / time-entry cadence. Loss-averse (drive 8) but forgiving (one "freeze" per month so a sick
  day doesn't nuke a 40-day streak — avoids the anxiety dark-pattern).
- **Badges / Achievements.** White-hat ("Closed 10 loops", "Zero stale weeks ×4", "Receipt
  Hawk"), some seasonal/scarce. Stored in `app_achievement`.
- **Quests (weekly, time-boxed).** "Close the loop" (file all expenses), "Fresh board" (no
  stale tasks by Friday), "Month-end ready" (accountant: TB ties, ledgers reconciled). Quests
  turn the chore into a goal with a deadline (scarcity) and a clear reward.
- **Team leaderboard (relatedness-first).** Rank **teams**, and within a team show *contribution
  share* and *most-helpful* rather than a brutal 1-to-N personal ranking — public personal
  ranking demotivates everyone below the top few (documented). Always opt-in to appear.
- **Pulse / celebrations.** Company Pulse on the dashboard (epic meaning); auto shout-outs in
  the activity feed when someone hits a streak/level or clears the last stale item.

---

## 5. The 4 experience phases (rollout journey)

- **Discovery** — *why bother?* Launch with the Transparency Score + Pulse so people see the
  point ("the company is more honest about itself, and I'm visibly part of it") before any points.
- **Onboarding** — first-week guided wins: log time once → instant XP + first badge; teach the
  loop with tiny, guaranteed successes.
- **Scaffolding** — the daily/weekly loop: streaks, quests, the leaderboard. This is where 90%
  of life happens; keep it fresh with variable bonuses so it doesn't go stale.
- **Endgame** — for veterans who maxed levels: mentor status ("your updates unblock the most
  people"), prestige/seasonal badges, helping onboard others, shaping team goals. Retention of
  your best people is the hardest and most valuable phase.

---

## 6. Anti-patterns we will NOT ship (explicit)

- ❌ **Pay-per-click points** (Goodhart bait) → event-sourced + outcome-weighted instead.
- ❌ **Public bottom-of-the-ladder ranking** (demotivates the majority) → team-first + opt-in.
- ❌ **Streaks with no mercy** (anxiety dark-pattern) → monthly freeze + gentle nudges.
- ❌ **Tying points to pay/bonus** (overjustification + cheating incentive) → recognition only.
- ❌ **Surveillance vibes** ("Big Brother counts your clicks") → frame as *your* score and *your
  team's* transparency; never punitive, manager view is supportive not policing.
- ❌ **Vanity metrics** (total clicks) → the headline is the truthful Transparency Score.

---

## 7. Proposed data model (additive, event-sourced)

All additive + idempotent, in the established migration style. Nothing existing changes.

```
app_points_event        -- append-only ledger; the source of truth for XP
  id, org_id, user_id, kind (enum: time_log, task_update, milestone_done,
  project_update, expense_filed, invoice_raised, loop_closed, unblock, quest, bonus …),
  points (int, may be negative for claw-back), source_table, source_id,
  occurred_at, awarded_at, note, season

app_achievement         -- badges earned (unique per user+badge)
  id, org_id, user_id, badge_key, earned_at, season, meta jsonb

app_quest (optional, later) -- time-boxed quest definitions + per-user progress
  id, org_id, key, title, window_start, window_end, target, reward_points, roles
app_quest_progress
  id, quest_id, user_id, progress, completed_at
```

Derived **at query time** (no extra tables, mirrors how the GL/finance views already work):
- **Level** = f(SUM(points)) ; **Streak** = consecutive periods with a qualifying event ;
  **Leaderboard** = SUM(points) by user/team over a window ; **Transparency Score** = live
  completeness/freshness computed from `app_task.last_status_at`, time entries, expenses, etc.

A background job (or action hooks) writes `app_points_event` rows from real actions — ideally
piggy-backing on the existing `app_audit_log` so we instrument once. **Phase 0 can compute the
Transparency Score with ZERO new tables** (pure derived query), proving value before we add the
points ledger.

---

## 8. Phased implementation

- **Phase 0 — Mirror (no game yet, no migration).** Ship the **Transparency Score** + company
  **Pulse** as derived views (owned-record freshness/completeness per person & team). This alone
  drives behaviour ("I can see my area is 78% current") and validates the metric before we
  gamify. Lets us measure the *baseline*.
- **Phase 1 — Core loop.** `app_points_event` + `app_achievement`; XP, levels, daily/weekly
  **streaks**, first **badges**, instant feedback on updates. Event-sourced from existing actions.
- **Phase 2 — Social & quests.** Team **leaderboard** (opt-in, relatedness-first), **weekly
  quests**, celebrations/shout-outs in the activity feed, surprise bonuses.
- **Phase 3 — Endgame & personalisation.** Seasons, prestige/mentor status, per-role quest
  tracks, manager "supportive" dashboards, tuning from telemetry.

---

## 9. How we'll know it worked (and catch gaming)

- **North star:** Transparency Score ↑ and **median data staleness ↓** (the real win).
- Adoption: DAU/WAU of update actions; % tasks non-stale; % time logged same-day; expense
  filing latency; invoice→payment latency.
- Health: rising score **without** rising rejected-expense / reopened-milestone / bounced-update
  rates (that divergence = gaming → tighten rules).
- Sentiment: pulse-check that already-motivated people don't feel "gamed" (overjustification
  watch).

---

### One-line summary
Make the ERP a place where keeping your data **truthful and current** earns you visible
**progress, a streak you're proud of, and your team's respect** — by rewarding the *real,
observed work* (event-sourced, outcome-weighted, decay-protected), staying ~75% White-Hat, and
treating points as recognition, never as pay. Start with an honest **Transparency Score**
(no migration), then layer XP → streaks → badges → team quests.

---

**Sources:** [Octalysis — 8 Core Drives (Yu-kai Chou)](https://yukaichou.com/gamification-examples/octalysis-gamification-framework/) ·
[White Hat vs Black Hat & the 4 Phases](https://yukaichou.com/gamification-study/white-hat-black-hat-gamification-octalysis-framework/) ·
[Self-Determination Theory (Ryan & Deci)](https://selfdeterminationtheory.org/SDT/documents/2000_RyanDeci_SDT.pdf) ·
[The Intrinsic Motivation RAMP](https://www.gamified.uk/gamification-framework/the-intrinsic-motivation-ramp/) ·
[Goodhart's Law & gamification of metrics](https://tdevroome.medium.com/goodharts-law-and-gamification-of-metrics-ff697ac86575) ·
[Gamification for Good — dark patterns in gamified UX](https://www.researchgate.net/publication/339487229_Gamification_for_Good_Addressing_Dark_Patterns_in_Gamified_UX_Design) ·
[Gamification in CRM (data-quality adoption)](https://www.smartico.ai/blog-post/gamification-crm-how-game-mechanics-transform-customer-relationships) ·
[31 Core Gamification Techniques](https://sa-liberty.medium.com/the-31-core-gamification-techniques-part-1-progress-achievement-mechanics-d81229732f07)
