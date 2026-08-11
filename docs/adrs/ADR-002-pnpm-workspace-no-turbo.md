# ADR-002 — pnpm Workspaces Over Turborepo

| Field | Value |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-05-09 |
| **Deciders** | Aditya Chilka (CEO) |
| **Links** | [development-plan.md §6](../development-plan.md) · [SPRINT_00](../sprints/SPRINT_00.md) |

---

## Context

The monorepo contains three apps (`web`, `pdf-svc`, `erpnext-custom`) and five packages (`company-config`, `gst`, `pdf-templates`, `ui`, `webhooks`). A build orchestration layer is needed to:

- Install dependencies efficiently across workspaces.
- Run builds, tests, and lint in dependency order.
- Cache artefacts so CI does not rebuild unchanged packages.

Two primary options evaluated: **pnpm workspaces alone** (with `--filter` for selective runs) vs **pnpm workspaces + Turborepo** (adds a task graph with remote caching).

---

## Decision

Use **pnpm workspaces** with `pnpm --filter` for workspace-aware installs and selective script runs. Do **not** add Turborepo in v1. Revisit at Phase 4 when the repo has more than 8 packages and CI cold build time exceeds 4 minutes.

---

## Rationale

**What Turborepo adds that we currently do not need:**

- Remote cache sharing across multiple CI machines — we have one developer and GitHub Actions free tier (1 concurrent runner). Cache hit benefit is near zero until team grows.
- Fine-grained task graph (`dependsOn` in `turbo.json`) — useful when 10+ packages have complex interdependencies. With 5 packages and a clear dependency direction (`ui` ← `web`, `gst` ← `pdf-svc`), `pnpm --filter ...packagename` covers it.
- Parallelism beyond `pnpm -r --parallel` — marginal on a single GitHub Actions runner.

**What pnpm alone gives us today:**

- Workspace protocol (`workspace:*`) for internal package refs — identical in both setups.
- Content-addressable store (`.pnpm-store`) — faster installs than npm/yarn without extra config.
- `pnpm --filter web build` for targeted builds in CI and local dev — covers 95% of the use case.
- Zero config maintenance overhead. Turborepo requires `turbo.json` task declarations for every script; misconfiguration silently skips caching and causes confusing CI failures.

**Cost of adding Turborepo prematurely:**

- `turbo.json` becomes a maintenance surface. Every new script (`db:migrate`, `pdf:test`) must be declared with correct `inputs`, `outputs`, and `dependsOn`, or the cache is wrong and tasks silently use stale outputs.
- Turborepo remote cache requires either Vercel's paid remote cache or a self-hosted cache server — both overkill at this stage.
- Ejecting Turborepo later is a non-trivial migration (remove `turbo.json`, update all CI scripts, verify caching still works via pnpm filters).

---

## Consequences

**Positive**
- Zero config overhead in week 0; scaffolding is faster.
- pnpm's content-addressable store keeps `node_modules` lean — critical on Vercel build runners with limited disk.
- `pnpm -r run lint && pnpm -r run test` is sufficient for CI.
- Package resolution is strict (no phantom dependencies), catching missing `package.json` entries early.

**Negative / Risks**
- No task-graph-aware parallelism — `pdf-svc` (Python) and `web` (Node) builds run sequentially unless CI matrix is set up manually.
- No remote cache — cold CI runs rebuild everything. Currently ~90 seconds; acceptable until team grows.

**Mitigations**
- GitHub Actions `strategy.matrix` can parallelize `web` and `pdf-svc` builds independently without Turborepo.
- Revisit decision at Phase 4 when CI cold build exceeds 4 minutes or a second developer joins.

---

## Alternatives Considered

| Option | Why rejected |
|---|---|
| Turborepo (now) | Overkill for 1 dev + 3 apps; config maintenance cost outweighs benefit at this stage |
| Nx | Heavier than Turborepo; more config; Angular-centric heritage; worse DX for this stack |
| npm workspaces | No content-addressable store; hoisting bugs with some packages; slower installs |
| Yarn Berry (PnP) | PnP compatibility issues with some Frappe-adjacent tools; more exotic debugging surface |
| Lerna | Legacy; now essentially a wrapper around pnpm/yarn workspaces with no additional value |
