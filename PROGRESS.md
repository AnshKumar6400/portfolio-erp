# Progress Notes

Running log of decisions, evidence, and open questions. Newest first.

## 2026-07-08 — CI was pre-existing broken (tsc OOM); fixed

First PR CI run failed — but NOT on my code. `apps/web` `tsc --noEmit` aborts with
`FATAL ERROR: ... JavaScript heap out of memory` (exit 134) on the runner's default
~2 GB Node heap. Confirmed **every** recent `main` CI run has been `failure` too —
this job has been red for weeks; the OOM is longstanding, not introduced here.

Fix: `NODE_OPTIONS=--max-old-space-size=4096` in the `apps/web` typecheck script
(~2x observed peak; tsc completes locally under 1800 MB). Proven effective — forcing
`--max-old-space-size=200` reproduces the OOM, so the flag genuinely controls the heap.

Applied in `package.json` rather than `.github/workflows/ci.yml` because the
integration token lacks GitHub `workflow` scope (git push of the workflow file was
rejected). The script-level fix also benefits local dev. Net effect: the CI gate
should go green for the first time in weeks.

## 2026-07-08 — Work complete; all meaningful gates green

Final verification (all commands re-run from clean state):
```
pnpm typecheck                          → exit 0 (6 workspaces)
pnpm -r run test                        → 698 pass / 50 skip (all suites)
node scripts/check-migration-drift.mjs  → exit 0
next build (no company.json)            → exit 0, graceful fallback
next build (with company.example.json)  → exit 0, 58/58 pages clean
biome check .                           → 84 errors + 1 warn (was 398)
diff secret/debug scan                  → clean
```

Key mid-course correction: `biome check --write --unsafe .` introduced regressions
— it rewrote `x!.y` → `x?.y` (type + semantics change, `string | undefined` errors
in 6 files) and `env['X']` → `env.X` (breaks `noPropertyAccessFromIndexSignature`
in the config package). Typecheck caught it; I reverted the 10 damaged files via
file-scoped `git checkout HEAD -- <files>`, re-applied safe-only fixes, and finished
the remaining rules by hand. Lesson: `--unsafe` is not safe for `noNonNullAssertion`.

Real bug found & fixed while triaging `noArrayIndexKey`: `TasksPanel` file-attachment
list keyed by array index while supporting mid-list removal → re-keyed to unique
`path`. The other 18 index-key hits were verified safe (react-pdf / static grids /
read-only rows) and left as documented.

Decision on lint scope: stopped at safe fixes rather than forcing `biome check` to 0.
Lint is advisory in CI; the residual is intentional patterns (`noNonNullAssertion`),
verified-safe static keys, valid ARIA, and one strict-index false positive. Forcing
zero would mean either 54 risky hand-edits or disabling rules to pass a gate — both
rejected. Documented honestly in PRODUCTION_READINESS.md instead.

## 2026-07-08 — Baseline established

Fresh clone; deps were not installed. Installed and ran every CI gate + a build.

```
pnpm install --frozen-lockfile          → exit 0 (Done in 17.8s)
pnpm typecheck                          → exit 0 (packages/* + apps/web clean)
pnpm --filter web test                  → 477 passed | 44 skipped (521)
pnpm -r run test                        → exit 0
node scripts/check-migration-drift.mjs  → exit 0 ("No migration drift")
npx biome lint --reporter=summary       → 196 errors, 1 warning
npx biome format                        → 20 files would reformat
pnpm --filter web build                 → FAILS (see below)
```

### Finding 1 — production build crashes on missing company config
`next build` compiles successfully (27s) but the "Generating static pages" step
throws while prerendering `/_not-found`:

```
[ERROR] Failed to load company config { ENOENT ... config/company.json }
Error occurred prerendering page "/_not-found"
  at ... generateMetadata (root layout)
```

Root cause: `apps/web/src/app/layout.tsx` `generateMetadata()` → `getCompanyBrand()`
→ `getCompanyConfig()` in `apps/web/src/lib/company-config.ts`, which throws if
neither `COMPANY_CONFIG_JSON` env nor `config/company.json` exists. The metadata
only needs `brand.wordmark` for the page title, yet a missing config takes down
the entire static export. `getCompanyBrand` is also called by `page.tsx` (landing)
and `components/brand/Logo.tsx` — all presentational.

Decision: make `getCompanyBrand()` degrade to safe brand defaults on failure
(presentational data only). Keep `getCompanyConfig()` — used for invoices/PDFs —
hard-failing, because an ERP must never emit financial documents with placeholder
GSTIN/PAN/bank data. This is a real resilience fix, not a test workaround.

### Finding 2 — `config/company.example.json` promised but missing
`.gitignore` (lines 4-8) and README both reference `config/company.example.json`
as the redacted placeholder to copy to `config/company.json`. Neither the file nor
the `config/` directory exists in the repo. `packages/company-config/src/testing.ts`
`BASE_FIXTURE` is a complete schema-valid config I can model a redacted example on.

Decision: create `config/company.example.json` satisfying the strict package schema
(`packages/company-config/src/schema.ts` `CompanyConfigSchema`), with clearly-
placeholder-but-format-valid values (valid GSTIN/PAN/IFSC patterns).

### Finding 3 — lint (advisory in CI) has 196 real errors
Breakdown: useNumberNamespace 79, noUnusedImports 28, noArrayIndexKey 24,
noUnusedVariables 19, useTemplate 15, useImportType 11, useButtonType 6,
noAssignInExpressions 5, useLiteralKeys 4, useExhaustiveDependencies 2,
noAutofocus 2, useExponentiationOperator 1, useSingleVarDeclarator 1.
Most are safe autofixes; the a11y/hooks/index-key ones need manual review.

### Build env note
`env.ts` validates at module load, so build needs env vars. Used Playwright's dummy
set + a real generated VAPID keypair (web-push validates the key is 65 bytes).
Env captured in scratchpad `build-env.sh` (dummy values only — never committed).
