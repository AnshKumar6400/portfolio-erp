# Production Readiness Plan

**Repo:** Caropet × RAPID CIRCUITRY in-house ERP SaaS (pnpm monorepo)
**Branch:** `claude/lucid-meitner-gcwpoe`
**Owner:** Orchestrator (staff-level lead)
**Started:** 2026-07-08

## Baseline (verified by command output — see PROGRESS.md)

| Gate | Command | Status |
|---|---|---|
| Install | `pnpm install --frozen-lockfile` | ✅ exit 0 |
| Typecheck | `pnpm typecheck` | ✅ exit 0 (6 workspaces) |
| Unit tests | `pnpm --filter web test` | ✅ 477 pass / 44 skip |
| Package tests | `pnpm -r run test` | ✅ pass |
| Migration drift | `node scripts/check-migration-drift.mjs` | ✅ exit 0 |
| Lint | `pnpm lint` (biome check) | ❌ 196 lint + ~20 format errors (advisory in CI) |
| Production build | `pnpm --filter web build` | ❌ crashes: missing company config → `generateMetadata` throws ENOENT |

The codebase is largely healthy. Work targets the two red gates (build, lint) plus
two concrete gaps found during investigation, mapping directly to the quality gate.

## Phases

### Phase 1 — State tracking & baseline ✅ DONE
- [x] Establish baseline against every CI gate + build.
- [x] Write PLAN.md / PROGRESS.md / tests.json / PRODUCTION_READINESS.md.

### Phase 2 — Production build blocker: company-config resilience ✅ DONE
- [x] Create `config/company.example.json` — redacted, schema-valid placeholder
      (validated against strict CompanyConfigSchema, load + write modes).
- [x] Harden `getCompanyBrand()` to fall back to safe brand defaults; keep
      `getCompanyConfig()` hard-failing for financial paths.
- [x] Verify `next build` exits 0 — both with config (58/58 pages clean) and
      without (graceful fallback).

### Phase 3 — Lint gate (safe fixes only) ✅ DONE (398 → 84 err)
- [x] Apply Biome safe autofixes (imports, `Number.*`, import type, formatting).
- [x] Hand-fix: 1 real index-key bug, `noAssignInExpressions` (parsers + `??=`),
      `noImplicitAnyLet` ×9, `noUnusedVariables` ×3, `useButtonType` ×6,
      justified `useExhaustiveDependencies` ignores.
- [x] Reverted an over-aggressive `--unsafe` autofix that broke types/semantics.
- [x] Re-ran typecheck + tests after every batch — no regressions.
- [~] Residual 84 advisory errors documented in PRODUCTION_READINESS.md
      (intentional patterns / verified-safe / false positives). Not forced to 0
      to avoid risky mass edits on an advisory gate.

### Phase 4 — Final verification, report, PR ✅ DONE
- [x] Re-ran all gates from scratch; evidence in PRODUCTION_READINESS.md.
- [x] Commit in logical chunks; push to designated branch; open draft PR.

## Explicitly out of scope (flagged, not attempted this pass)
- Restoring the 44 skipped invoice-parser tests (need real vendor PDF fixtures,
  which are gitignored and unavailable here).
- Broad security hardening / feature work — recorded as follow-ups in the report.
- `next.config.ts` `typescript.ignoreBuildErrors: true` — noted risk; tsc runs
  separately in CI so type errors are still caught.
