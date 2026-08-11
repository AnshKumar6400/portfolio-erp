# Stack Best Practices — Caropet / RAPID CIRCUITRY (May 2026)

**Drafted**: 2026-05-09
**Audience**: Scaffolding agents (planner, coder, tester) working on `apps/web`, `apps/pdf-svc`, `apps/erpnext-custom`, and `packages/*`.
**Authority**: Prefer official documentation cited inline over any blog post. Pinned versions reflect the current stable state as of May 2026.

---

## 1. pnpm v9+ Workspaces — apps/* + packages/* without Turborepo

The repo is already laid out as `apps/web`, `apps/pdf-svc`, `apps/erpnext-custom`, and `packages/{company-config,gst,pdf-templates,ui,webhooks}`. Build orchestration is handled by pnpm filters and a thin npm-script convention; we do not introduce Turborepo until pipeline complexity justifies it.

- **pnpm version**: pin `"packageManager": "pnpm@9.15.x"` in root `package.json`. pnpm 9 is the current LTS line for monorepo features; pnpm 10/11 also work, but 9 keeps maximum tooling compatibility (Vercel, GitHub Actions, Frappe Cloud) (https://pnpm.io/workspaces).
- **`pnpm-workspace.yaml`** at repo root: `packages: ["apps/*", "packages/*"]`. The file *must* sit beside the root `package.json` for pnpm to detect the workspace (https://pnpm.io/workspaces).
- **Internal linking**: every internal dep uses the `workspace:*` protocol — pnpm refuses to fall back to the registry, which prevents version drift (`"@rapidcircuitry/company-config": "workspace:*"`) (https://pnpm.io/workspaces#workspace-protocol-workspace).
- **Hoist shared dev tooling** (`typescript`, `vitest`, `@biomejs/biome`, `@playwright/test`, `tsup`) to the root with `pnpm add -Dw <pkg>`; per-app deps live in their own `package.json`.
- **Shared `tsconfig.base.json`** at the root with `"strict": true`, `"moduleResolution": "bundler"`, `"target": "ES2022"`, `"lib": ["ES2023","DOM","DOM.Iterable"]`. Every package extends it (`"extends": "../../tsconfig.base.json"`) and only adds `outDir`, `rootDir`, and `composite` flags.
- **Path aliases** stay package-local (`@/*` inside `apps/web`, `@rapidcircuitry/ui` from any consumer); never reach across folders with `../../packages/...` imports.
- **Build orchestration**: a root `package.json` script `"build": "pnpm -r --workspace-concurrency=4 run build"` runs every package's `build` script in topological order. Use `--filter @rapidcircuitry/web...` to build a target plus its internal dependents before deploying (https://pnpm.io/filtering).
- **`onlyBuiltDependencies`**: in `pnpm-workspace.yaml`, allow-list native build scripts (`["esbuild", "@biomejs/biome", "sharp"]`) — pnpm 9 blocks unknown postinstall scripts by default for supply-chain safety.
- **Lockfile discipline**: commit `pnpm-lock.yaml`; CI runs `pnpm install --frozen-lockfile`. Never commit per-app lockfiles.
- **When to graduate to Turborepo**: once `pnpm -r build` exceeds ~90 s on a clean checkout, or you need remote caching across CI runners. Until then, pnpm filters + GitHub Actions path filters give us 80 % of the wins for 0 % of the config.

## 2. Next.js 15+ App Router — Server Actions, Route Handlers, env, PPR

`apps/web` runs on Next.js 15. The 2026 stable line is Next 15.x (Next.js 16 ships PPR by default but our hosting/agent ecosystem is calibrated to 15). Default to **Server Components**; reach for `"use client"` only when you need interactivity, browser APIs, or React hooks.

- **Server Actions for in-app mutations** triggered by users (form submits, optimistic UI). Each action: `"use server"`, validate input with Zod `safeParse`, do the work, call `revalidatePath` or `revalidateTag`, return a typed `{ ok: true } | { ok: false, error }` object. Heuristic: *human-triggered → Server Action; machine-triggered → Route Handler* (https://nextjs.org/docs/app/getting-started/route-handlers).
- **Route Handlers (`app/api/.../route.ts`)** are reserved for: ERPNext webhooks (HMAC-verified), NIC IRP retry callbacks, BullMQ job triggers, signed-URL fetchers for Vercel Blob, and the `/api/auth/*` routes Auth.js owns. They are **uncached by default** in Next 15 — opt in explicitly with `export const dynamic = 'force-static'` only on read-only public routes.
- **Auth wrapper**: re-export an `auth()` helper from `@/auth.ts` (Auth.js v5 returns it from `NextAuth(...)`) and call it at the top of every Server Action and protected Route Handler. Never trust client-supplied user IDs (https://authjs.dev/getting-started/migrating-to-v5).
- **Env management**: keep `.env.example` committed; real secrets in Vercel project envs (Production / Preview / Development). Read with `process.env.X` only inside server code; expose to the client by prefixing `NEXT_PUBLIC_` (`NEXT_PUBLIC_VAPID_PUBLIC_KEY` is the canonical example) (https://nextjs.org/docs/app/guides/progressive-web-apps).
- **`src/env.ts`**: validate every env var with a Zod schema at boot. Server build fails fast if `RESEND_API_KEY`, `BLOB_READ_WRITE_TOKEN`, `AUTH_SECRET`, or `ERPNEXT_BASE_URL` are missing.
- **Partial Prerendering (PPR)**: in Next 15 PPR is still flagged `experimental.ppr = 'incremental'` and we opt in per-route with `export const experimental_ppr = true` (https://github.com/vercel/next.js/issues/71587). Use it for the CEO dashboard shell so static layout streams instantly while the cash tile suspends.
- **`<Suspense>` discipline**: wrap every dynamic data fetch in `<Suspense fallback={<Skeleton/>}>`; PPR requires it to know what to defer.
- **Metadata + manifest**: `app/manifest.ts` returns `MetadataRoute.Manifest`; Next.js generates `manifest.webmanifest`. PWA install requires HTTPS + valid manifest + 192/512 icons (https://nextjs.org/docs/app/guides/progressive-web-apps).
- **No `next/image` for letterhead PDFs** — those are rendered server-side by `pdf-svc`; keep image optimisation only for screen-rendered logos and customer photos.
- **Telemetry off**: `NEXT_TELEMETRY_DISABLED=1` in CI and Vercel envs.

## 3. Tailwind v4 with `@theme` — tokens, dark mode, shadcn integration

We use **Tailwind v4.1+** (text-shadow, `mask-*`, OKLCH colors). Node 20+ required, pnpm 9+ confirmed (https://tailwindcss.com/blog/tailwindcss-v4-1).

- **Install**: in `apps/web`, `pnpm add -D tailwindcss @tailwindcss/postcss`, add `@tailwindcss/postcss` to `postcss.config.mjs`. No `tailwind.config.js` is needed in v4 — configuration moves to CSS (https://tailwindcss.com/docs).
- **`app/globals.css`**: start with `@import "tailwindcss";` then declare tokens inside `@theme inline { ... }` for shadcn compatibility, and override with `:root` / `.dark` blocks for the actual values. shadcn's codemod migrates v3 HSL variables to OKLCH automatically (https://ui.shadcn.com/docs/tailwind-v4).
- **Brand tokens**: pull `--brand-primary` from `/config/company.json` (`#C8102E`) into the `:root`, surface as `--color-brand-primary` via `@theme inline`. Tailwind utilities like `bg-brand-primary text-brand-foreground` then resolve against the company config.
- **Dark mode**: keep the v3 pattern — `darkMode: 'class'` is implicit; toggle by adding `.dark` to `<html>`. Both `:root` and `.dark` blocks define the same token names with different OKLCH values; `@theme inline` maps them once (https://ui.shadcn.com/docs/theming).
- **Container queries are first-class** — use `@container` and `@xl:` variants for the invoice composer, which renders inside variable-width drawers.
- **Indian currency typography**: register `Inter` and `Noto Sans Devanagari` once in `@theme { --font-sans: "Inter, ..."; --font-devanagari: "Noto Sans Devanagari, ..."; }`; use `font-devanagari` utility on amount-in-words spans.
- **Plugins**: only `@tailwindcss/typography` (for portal Markdown) — other v3 plugins are unnecessary in v4.
- **Don't reintroduce `tailwind.config.js`**: v4 reads CSS as the source of truth; mixing the two creates double-load issues with shadcn.

## 4. shadcn/ui v3 — registry-based, no node_modules

shadcn's CLI v4 (March 2026) and component registry v3 are the current line. Components copy into your repo (`apps/web/components/ui/*`) — they are **not** an npm dependency, so they are auditable and forkable (https://ui.shadcn.com/docs/changelog/2026-03-cli-v4).

- **Init once**: `pnpm dlx shadcn@latest init` inside `apps/web` writes `components.json` with style (`new-york`), Tailwind v4 mode, RSC (true), TS aliases, and registry URLs (https://ui.shadcn.com/docs/components-json).
- **Add components**: `pnpm dlx shadcn@latest add button form table dialog sheet sonner` — preview with `--dry-run --diff` before commit.
- **Shared registry for `packages/ui`**: configure a private registry pointer in `components.json#registries`. We re-publish branded variants (e.g., `InvoiceTable`) under `@rapidcircuitry/ui`; consumers in `apps/web` install with `pnpm dlx shadcn@latest add @rapidcircuitry/InvoiceTable`.
- **Fonts as registry items**: shadcn CLI v4 treats fonts as first-class registry types — use `add` to install Inter + Noto Sans Devanagari with the right subset metadata (https://ui.shadcn.com/docs/changelog/2026-03-cli-v4).
- **No upgrades from npm**: when Radix releases a fix, run `pnpm dlx shadcn@latest add --all --overwrite` to re-pull. Diff in the PR; never blind-overwrite a brand-customised component.
- **Theme switcher**: copy `mode-toggle` from registry; persist preference in a cookie so SSR renders the correct class.
- **Forms**: pair `react-hook-form` with shadcn `form.tsx` and the **Zod resolver** (`@hookform/resolvers/zod`) for client UX; revalidate on the server via Server Actions.
- **Sonner** is the official toast surface in shadcn v3; do not use the deprecated `toast` from radix-toast.

## 5. Auth.js v5 — Resend magic link + OTP, Postgres adapter, RBAC middleware

Auth.js v5 (stable since late 2024) is the current line; v5.x ships first-class Resend support and a clean middleware API (https://authjs.dev/getting-started/migrating-to-v5).

- **Versions**: `next-auth@^5`, `@auth/pg-adapter` (Postgres) or `@auth/drizzle-adapter` (if we adopt Drizzle for `app_*` tables). Both adapters target the standard Auth.js DB models — `users`, `accounts`, `sessions`, `verification_token` (https://authjs.dev/getting-started/adapters/pg).
- **File split**: `auth.config.ts` holds providers + callbacks (edge-safe, imported by middleware); `auth.ts` calls `NextAuth(authConfig)` with the Postgres adapter (Node-only) and exports `{ auth, handlers, signIn, signOut }` (https://authjs.dev/getting-started/migrating-to-v5).
- **Resend provider**: `import Resend from "next-auth/providers/resend"; providers: [Resend({ from: "no-reply@rapidcircuitry.com" })]`. Set `AUTH_RESEND_KEY` in Vercel envs; the domain must be verified in Resend first (https://authjs.dev/getting-started/providers/resend).
- **OTP fallback** for non-tech users: implement a custom `Credentials` provider that issues a 6-digit code via Resend transactional template, stores `(email, code, expires_at, used)` in `app_otp`, and validates on submit. Magic link is the default; OTP is the explicit "Email me a code" alt.
- **Postgres schema**: run the canonical Auth.js migration once in the same DB Frappe uses, but keep tables in the `app_*` schema to avoid colliding with Frappe's `tabUser`. The Postgres adapter expects `users(id uuid pk, email text unique, ...)`, `accounts`, `sessions`, `verification_token` (https://authjs.dev/reference/adapter/pg).
- **JWT session strategy** for serverless friendliness; tradeoff is no server-side revoke. Mitigate with short `maxAge: 60 * 60` (1 hour) + sliding refresh; for high-trust actions (approve PO > ₹50k) re-prompt with `signIn("resend", { redirect: false })`.
- **RBAC in middleware**: `proxy.ts` (Next 16) / `middleware.ts` (Next 15) imports `auth` from `auth.config.ts`, reads `req.auth.user.role`, and gates `/admin/*`, `/portal/vendor/*`, `/portal/customer/*`, `/portal/ca/*`. Roles seeded as enum: `ceo | accountant | pm | engineer | sales | vendor_user | customer_user | ca_readonly`.
- **Callbacks order**: keep the `session` and `jwt` callbacks in `auth.config.ts` so middleware sees the role before the route runs; placing them in `auth.ts` runs them *after* middleware (https://authjs.dev/getting-started/migrating-to-v5).
- **Session in Server Actions**: `const session = await auth(); if (!session?.user) throw new Error("UNAUTHENTICATED");` is the first line of every mutating action.
- **CSRF**: built-in for Server Actions when called from the React tree; Route Handlers must verify origin header for non-GETs.

## 6. Zod at IO boundaries — types, safeParse, server actions

Zod 3.24+ (or Zod 4 if released stable) is the runtime validator at every external boundary: form input, IRP responses, Frappe webhooks, bank CSVs, Resend events (https://github.com/colinhacks/zod).

- **Single source of truth**: schemas live in `packages/<domain>/schemas.ts` and are re-exported as types via `export type Invoice = z.infer<typeof InvoiceSchema>`. UI, Server Actions, and pdf-svc all consume the same shape.
- **`safeParse` over `parse`** at IO boundaries: returns a discriminated `{ success: true, data } | { success: false, error }` — no try/catch noise, easy to map to typed action errors.
- **Server Action shape**: `'use server'; export async function createInvoice(formData: FormData) { const parsed = InvoiceSchema.safeParse(Object.fromEntries(formData)); if (!parsed.success) return { ok: false, fieldErrors: parsed.error.flatten().fieldErrors }; ... }`.
- **`zod-form-data`** adapter (or `Conform` if we adopt it) coerces `FormData` numbers/booleans cleanly — avoid hand-rolling coercion.
- **Strict modes**: use `.strict()` on inbound webhook schemas so we reject unexpected fields (catches Frappe schema drift early) and `.passthrough()` only when forwarding to ERPNext.
- **Branded types** for sensitive IDs: `z.string().regex(/^[0-9]{15}$/).brand<"GSTIN">()` prevents accidental mixing of GSTIN and PAN strings.
- **Server-side never trusts TS**: TypeScript types vanish at runtime — Zod is the only gate against injection / type confusion. Apply this even when the same TS interface is shared.
- **Error messages**: build a `formatZodError(err)` helper in `packages/ui` that returns localized, human-friendly strings (especially for GST and HSN errors).
- **Discriminated unions** for document state: `z.discriminatedUnion("status", [DraftSchema, SubmittedSchema, IrnPendingSchema, IssuedSchema])` mirrors the invoice lifecycle.

## 7. WeasyPrint — invoice PDFs with ₹ + Devanagari

`apps/pdf-svc` is a thin FastAPI wrapper around WeasyPrint 68+. WeasyPrint is the canonical Python-side renderer for CSS Paged Media because it implements `@page`, running headers/footers, and font subsetting natively (https://weasyprint.org/, https://doc.courtbouillon.org/weasyprint/stable/api_reference.html).

- **Dockerfile base**: `FROM python:3.13-slim`. Install OS deps once: `apt-get install -y libpango-1.0-0 libpangoft2-1.0-0 libcairo2 libharfbuzz0b fonts-noto fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji shared-mime-info`. Without Pango + HarfBuzz, Devanagari shaping fails silently.
- **Fonts**: copy `Inter-*.ttf` and `NotoSansDevanagari-*.ttf` into `/usr/local/share/fonts/` and run `fc-cache -f`. WeasyPrint discovers them via fontconfig; embed-and-subset is automatic (https://github.com/Kozea/WeasyPrint/issues/1318).
- **₹ glyph**: Inter and Noto Sans both contain `U+20B9`. Always set `<meta charset="utf-8">` and write the literal `₹` character — never `&#8377;` after CSS-derived `content:` (some renderers mis-substitute).
- **CSS Paged Media skeleton**: `@page { size: A4; margin: 25mm 18mm 22mm 18mm; @top-center { content: element(letterhead); } @bottom-center { content: "Page " counter(page) " of " counter(pages); } }` — letterhead is a fixed `running()` element so it appears on every page.
- **Page-break rules**: `tr.invoice-line { page-break-inside: avoid; }`; `thead { display: table-header-group; }` (repeats header on each page); `.totals-block { page-break-before: avoid; }` to keep totals with the last line.
- **Devanagari fallback**: `font-family: "Inter", "Noto Sans Devanagari", sans-serif;` lets WeasyPrint pick Noto for codepoints Inter lacks. Keep amount-in-words inside `<span lang="hi">` so HarfBuzz applies Indic shaping.
- **`FontConfiguration`** API: pass `font_config=FontConfiguration()` when calling `HTML(...).write_pdf(stylesheets=[...], font_config=font_config)` — required for `@font-face` URLs and predictable subset behavior.
- **Templating**: Jinja2 renders HTML; pass the company-config dict + `Decimal`-safe number formatter (Indian comma grouping `1,23,45,678.00`).
- **Performance**: WeasyPrint is CPU-bound, ~300-700 ms per A4 invoice. Run with `--workers 2` Uvicorn workers; cache `FontConfiguration()` at module scope.
- **Reproducibility**: pin `weasyprint==68.x`, `pydyf`, `tinycss2`, `cssselect2`, `Pillow`, `fonttools`, `pyphen` in `requirements.txt`; lock with `uv pip compile`.

## 8. FastAPI deploy — best fit for low-volume scheduled PDF render

Volume target: ~50–500 PDFs/day, bursts on month-end. Cold starts must stay under 2 s for CEO UX. Comparing the four Python hosts (https://render.com/articles/fastapi-deployment-options, https://fly.io/docs/python/frameworks/fastapi/, https://devtoolpicks.com/blog/railway-vs-render-vs-fly-io-solo-developers-2026):

- **Recommendation: Render** — $7/mo "Starter" instance keeps the WeasyPrint container always-on, no cold start, BYO Dockerfile, integrates a managed Postgres (which we don't need here since Frappe owns DB), Heroku-style git deploys. Predictable monthly cost matches the ~₹13k/mo budget.
- **Why not Vercel Python**: WeasyPrint requires native libs (Pango, Cairo, HarfBuzz) that exceed Vercel's 250 MB function size and don't fit the Edge runtime; Vercel Python is best for small glue endpoints, not heavy renderers.
- **Why not Fly.io**: great fit, but multi-region complexity is wasted for a single-region (Mumbai/Singapore) Indian invoicing use case. Keep Fly.io as Plan B if Render latency disappoints.
- **Why not Railway**: removed prepaid credit option in early 2026; usage-based pricing risks bill spikes during month-end bursts.
- **Why not AWS Lambda / Vercel Functions**: cold start + native deps + 50 MB layer cap make WeasyPrint painful; only revisit if volume crosses 5k/day.
- **Concrete plan**: `apps/pdf-svc/Dockerfile` + `render.yaml` (or dashboard-configured) → service named `pdf-svc-prod`, region `singapore`, plan `starter`, health check `/healthz`, env vars `WEASY_FONT_DIR`, `BLOB_READ_WRITE_TOKEN`, `SENTRY_DSN`.
- **Scheduling**: Render Cron Jobs trigger nightly GSTR-2B fetch + monthly retention export. For ad-hoc renders, BullMQ (running next to `apps/web`) calls `pdf-svc` over HTTPS with an HMAC header.

## 9. BullMQ + Upstash Redis — IRP retry, DLQ, idempotency, schedules

BullMQ is the queue runtime; Upstash provides serverless Redis. BullMQ polls Redis even at idle, so use **Upstash Fixed plans** rather than pay-as-you-go (https://upstash.com/docs/redis/integrations/bullmq).

- **Connection**: `new Queue('irp-retry', { connection: { host, port: 6379, password, tls: {} } })` — TLS is mandatory on Upstash. Reuse one `IORedis` instance per process (https://docs.bullmq.io/).
- **Queues we need**: `irp-retry`, `pdf-render`, `webpush-fanout`, `gstr2b-sync`, `bank-csv-import`, `email-outbound`. Each in its own queue for isolation and per-queue rate limits.
- **Retry**: `attempts: 8, backoff: { type: 'exponential', delay: 3000 }` — 7 retries over ~13 minutes for IRP, matches NIC IRP transient-error envelope (https://docs.bullmq.io/guide/retrying-failing-jobs).
- **Dead Letter Queue (DLQ)**: BullMQ does not auto-DLQ. In `worker.on('failed', ...)`, when `job.attemptsMade >= job.opts.attempts`, copy `job.data + lastError` to a `${queueName}:dlq` Queue, then `job.discard()` (https://oneuptime.com/blog/post/2026-01-21-bullmq-dead-letter-queue/view).
- **Idempotency**: set `jobId` to a deterministic hash — for IRP, `sha256(invoiceId + ':' + IRPProvider)`; BullMQ rejects duplicates. For PDF renders, `sha256(docType + docId + version)`. Workers must also be idempotent: external HTTP calls keyed by the same `jobId`.
- **Scheduled / repeatable**: `queue.upsertJobScheduler('gstr2b-nightly', { pattern: '0 2 * * *' /* 02:00 IST */ }, { name: 'sync', data: {} })`. Use `upsertJobScheduler` (not the older `add({ repeat })`) so deploys don't multiply schedules.
- **Delayed jobs**: `queue.add('reminder', data, { delay: 24 * 60 * 60 * 1000 })` for "PI valid 15 days" follow-up emails.
- **Concurrency + rate limit**: `new Worker(name, fn, { concurrency: 4, limiter: { max: 60, duration: 60_000 } })` — keeps NIC IRP under their 60 rpm soft cap.
- **Observability**: emit Sentry breadcrumbs in `failed`, `completed`, `stalled` events; expose `/admin/queues` with `@bull-board/express` mounted on a Route Handler behind Auth.js admin role.
- **Worker location**: BullMQ workers cannot run in Vercel serverless functions (long-lived). Run them on the same Render instance as `pdf-svc` or a tiny dedicated `apps/worker` Node service.

## 10. Web Push (VAPID) — end-to-end, iOS PWA quirks

Web Push is supported on iOS 16.4+ but **only when the PWA is installed to the Home Screen** (https://nextjs.org/docs/app/guides/progressive-web-apps).

- **Generate VAPID keys**: `pnpm dlx web-push generate-vapid-keys` once; store private in Vercel env (`VAPID_PRIVATE_KEY`), public as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
- **Subscription flow** (client): feature-detect `'serviceWorker' in navigator && 'PushManager' in window`; register `/sw.js` with `scope: '/'` and `updateViaCache: 'none'`; call `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(NEXT_PUBLIC_VAPID_PUBLIC_KEY) })`.
- **Persistence**: a Server Action `subscribeUser(sub)` stores `(user_id, endpoint, p256dh, auth, user_agent, created_at)` in `app_push_subscription`; uniqueness on `(user_id, endpoint)`.
- **Sending** (server): `import webpush from 'web-push'; webpush.setVapidDetails('mailto:aditya@rapidcircuitry.com', pub, priv); await webpush.sendNotification(sub, JSON.stringify({ title, body, url }));`. Catch 404/410 to prune dead subscriptions.
- **Service worker** (`public/sw.js`): listen for `push` and `notificationclick`; in `notificationclick`, `clients.matchAll()` to focus an open tab if found, else `clients.openWindow(url)`.
- **iOS install hint UI**: detect `/iPad|iPhone|iPod/.test(navigator.userAgent)` + `!window.matchMedia('(display-mode: standalone)').matches` and show "Tap Share → Add to Home Screen". Without this, CEO won't get pushes (https://webscraft.org/blog/pwa-pushspovischennya-na-ios-u-2026-scho-realno-pratsyuye?lang=en).
- **iOS quotas**: iOS silently throttles after ~3 user-dismissed pushes/day per origin. Make every push actionable; pair with email + SMS for high-value (>₹2L) approvals.
- **Headers for `sw.js`**: `Cache-Control: no-cache, no-store, must-revalidate`, `Content-Type: application/javascript; charset=utf-8`, strict CSP. Configure in `next.config.js#headers()`.
- **HTTPS everywhere**: a single HTTP redirect breaks SW registration on iOS. Vercel terminates TLS — fine; if proxying through Cloudflare, set "Always Use HTTPS" + "Full (strict)".
- **Local dev**: `next dev --experimental-https` for SW testing; alternatively use `mkcert` and `next dev` with custom certs.
- **EU caveat**: iOS Web Push works fine in India; the EU side has DMA-related browser-engine differences — irrelevant to us today.

## 11. Vercel Blob (private) — signed access, deletion, GDPR purge

We use **Private** Vercel Blob stores (not Public) for invoice PDFs, vendor invoice attachments, and expense receipts. Requires `@vercel/blob >= 2.3` and `vc CLI >= 50.20.0` (https://vercel.com/docs/vercel-blob/private-storage).

- **Create**: `vercel blob create-store rapidcircuitry-prod --access private`. The auto-injected `BLOB_READ_WRITE_TOKEN` is the *only* way to read/write — guard it like a database password.
- **Upload**: server-side `await put(pathname, file, { access: 'private', cacheControlMaxAge: 60*60*24*30, addRandomSuffix: false })`. Pathnames mirror the doc series — `invoices/RC-2026-27-0001.pdf`.
- **Serve**: a Route Handler `app/api/blob/route.ts` authenticates via `auth()`, verifies the user can access the `pathname` (RBAC: invoice owner OR admin OR CA), then `get(pathname, { access: 'private' })` and streams the response. Set `Cache-Control: private, no-cache` (or `no-store` for highly sensitive PII).
- **ETag revalidation**: forward `If-None-Match` from the browser into `get(pathname, { ifNoneMatch })`; respond `304` when unchanged — saves Fast Origin Transfer charges.
- **Delete**: `await del(url)` is idempotent — safe to call from BullMQ's compensating worker. For multi-blob purge, pass an array of URLs.
- **GDPR-style purge**: keep an `app_blob_index` table (`pathname, owner_user_id, doc_type, doc_id, deleted_at`). On user deletion request, `select pathnames where owner_user_id = ?` then `del([...])` in batches of 100, and `update ... set deleted_at = now()` — never hard-delete the index row, since audit retention requires the *event* to persist 8 years.
- **No CDN caching for private blobs**: never set `s-maxage` — a misconfig could leak across users. Auth must run beside `get()` in the same Route Handler.
- **Custom domain**: optional — we serve through `accounting.rapidcircuitry.com/api/blob`; cleaner than `*.private.blob.vercel-storage.com`.
- **Cost ceiling**: at <100 GB and <500 reads/day we sit deep in the included tier. Add a nightly `pnpm tsx scripts/blob-usage-report.ts` to email volume to `aditya@rapidcircuitry.com`.
- **8-year retention**: Vercel Blob is fine for hot storage; once a year, a cron exports a per-FY archive (`fy=2026-27.zip`) to S3 Glacier Deep Archive for the legal 8-year hold (CGST §36).

## 12. Frappe v15 custom app — folder layout, hooks, REST, webhook HMAC

`apps/erpnext-custom` is a standard Frappe app installable on Frappe Cloud. Frappe v15 is on Python 3.11/3.12 + Node 20.

- **Skeleton**: `bench new-app rapidcircuitry` produces `rapidcircuitry/{rapidcircuitry, hooks.py, modules.txt, public, fixtures, patches.txt}`. Custom DocTypes (`Project`, `BOM Version`, `Engineering Milestone`, `PCB Stackup`) live in `rapidcircuitry/rapidcircuitry/doctype/<snake_case>/`.
- **`hooks.py` essentials** (https://docs.frappe.io/framework/v15/user/en/python-api/hooks):
  - `app_name`, `app_publisher`, `app_version` — read by Frappe Cloud installer.
  - `doc_events = { "Sales Invoice": { "on_submit": "rapidcircuitry.events.sales_invoice.on_submit" } }` for IRN trigger.
  - `scheduler_events = { "daily": ["rapidcircuitry.tasks.daily.fetch_gstr2b"], "cron": { "0 */6 * * *": ["..."] } }`.
  - `fixtures = ["Custom Field", {"dt": "Property Setter", "filters": [["module", "=", "RapidCircuitry"]]}]` — exports custom fields with `bench export-fixtures` for repeatable installs.
  - `permission_query_conditions` to enforce `org_id` row filtering once we go multi-tenant.
- **REST API** (https://docs.frappe.io/framework/user/en/api/rest): every DocType auto-exposes `/api/resource/{DocType}/{name}` and `/api/method/{module.path.fn}`. Auth via API Key + Secret in the `Authorization: token <key>:<secret>` header (one keypair per integration; rotate quarterly).
- **Custom RPC**: `@frappe.whitelist(allow_guest=False)` on a Python function exposes it at `/api/method/rapidcircuitry.api.invoices.get_with_lines`. Always validate inputs and check `frappe.has_permission`.
- **Webhooks**: configure in Frappe UI → Webhook DocType. Set "Enable Security" → Frappe sends `X-Frappe-Webhook-Signature: <base64(hmac_sha256(secret, raw_body))>` (https://docs.frappe.io/framework/user/en/guides/integration/webhooks).
- **HMAC verification on Next.js side** (Route Handler `app/api/frappe-webhook/route.ts`):
  ```ts
  const raw = await req.text();
  const expected = crypto.createHmac('sha256', process.env.FRAPPE_WEBHOOK_SECRET!).update(raw).digest('base64');
  const got = req.headers.get('x-frappe-webhook-signature');
  if (!got || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(got))) return new Response('bad sig', { status: 401 });
  ```
- **Payload templating**: Jinja in the Webhook DocType — keep payloads minimal and stable: `{ "id": "{{ doc.name }}", "doctype": "{{ doc.doctype }}", "modified": "{{ doc.modified }}" }`. Next.js then re-fetches the full record via REST. Avoids replaying stale payload data.
- **Idempotency**: webhook handler stores `(doctype, name, modified)` in `app_webhook_seen`; ignore duplicates.
- **Migration discipline**: every schema change ships as a Frappe `patches.txt` entry — never edit DocType JSON in the cloud directly.
- **GPL escape hatch**: keep DocType JSONs in our git repo. Frappe Cloud can be re-pointed to a self-hosted bench by `bench get-app` from our repo.

## 13. Testing — Vitest, Playwright, pytest, golden PDF

Coverage target 80 % per `~/.claude/rules/common/testing.md`. Three runners, three layers.

- **Vitest 2.x** for unit + integration in `apps/web` and `packages/*`. One root `vitest.config.ts` declares projects: `{ test: { projects: ['apps/*', 'packages/*'] } }` so `pnpm test` runs them all (https://vitest.dev/guide/browser/visual-regression-testing).
- **Per-package config** extends a base `tools/vitest.base.ts` (jsdom for UI, node for server, edge-runtime for middleware tests). React Testing Library + `@vitest/browser` for component tests.
- **Coverage**: `@vitest/coverage-v8`; thresholds `{ lines: 80, branches: 75, functions: 80, statements: 80 }` enforced in CI.
- **Playwright 1.50+** for E2E in `apps/web/tests/e2e/*.spec.ts`. Trace recording: `use: { trace: 'on-first-retry', video: 'retain-on-failure', screenshot: 'only-on-failure' }`.
- **Critical flows** (10–15 specs): login (magic link), customer create, quotation→proforma→invoice→IRN sandbox, PO→GRN→bill→2B match, CEO dashboard renders, push subscription, vendor portal upload.
- **Golden PDF testing**: render letterhead PDF in pytest (`apps/pdf-svc/tests/test_golden.py`); convert page 1 to PNG with `pdf2image` (Poppler), diff against `tests/golden/RC_invoice_v1.png` using `pixelmatch`-equivalent (`Pillow.ImageChops` + tolerance ≤ 0.5 % differing pixels) (https://playwright.dev/docs/test-snapshots).
- **Update flow**: when letterhead changes intentionally, run `pytest --update-golden`; PR diff includes the new PNG so it's reviewable.
- **pytest config**: `pyproject.toml` with `pytest-asyncio`, `httpx` AsyncClient against the FastAPI app, `freezegun` for deterministic dates (`2026-04-01` for FY-start tests).
- **Frappe tests**: use `bench --site test_site run-tests --app rapidcircuitry`; mock NIC IRP with `responses` library; never hit live IRP from CI.
- **Test data**: `pnpm tsx scripts/seed-test.ts` builds a Caropet-shaped fixture (5 customers, 5 vendors, 10 items, 1 sample invoice) idempotently.

## 14. CI/CD — GitHub Actions, per-app jobs, preview deploys, secret rotation

Single repo, multiple deploy targets. We *don't* use Turborepo Remote Cache yet — path filters do the job.

- **Workflow files** in `.github/workflows/`:
  - `ci.yml` — runs on PR; matrix-spawns lint+typecheck+test per affected app via `dorny/paths-filter`.
  - `deploy-web.yml` — on push to `main` and on `workflow_dispatch`; deploys `apps/web` to Vercel using the Vercel CLI.
  - `deploy-pdf-svc.yml` — on changes under `apps/pdf-svc/**`; builds Docker, pushes to Render with `render-deploy-action`.
  - `deploy-erpnext.yml` — on changes under `apps/erpnext-custom/**`; pushes the Frappe app branch and triggers Frappe Cloud's "Update App" via API.
- **Path filtering** (`dorny/paths-filter`): outputs `web`, `pdf`, `erpnext` booleans; downstream jobs `if: needs.changes.outputs.web == 'true'` (https://pockit.tools/blog/github-actions-monorepo-runners-guide-2026/).
- **Caching**: `actions/setup-node@v4` + `cache: 'pnpm'`; `astral-sh/setup-uv@v3` for Python with `enable-cache: true`. WeasyPrint deps are baked into the Docker base image, not reinstalled per CI run.
- **Vercel preview**: Vercel's GitHub integration auto-creates preview URLs for every PR scoped to `apps/web`. Configure project root in Vercel → "Root Directory: `apps/web`"; install command `pnpm install --frozen-lockfile`; build `pnpm --filter web build` (https://vercel.com/docs/git/vercel-for-github).
- **Production gate**: branch protection on `main` requires `ci / all-checks-pass`; only `aditya@rapidcircuitry.com` can push.
- **Secrets**: store in GitHub Environments (`production`, `preview`). Rotate quarterly: `RESEND_API_KEY`, `BLOB_READ_WRITE_TOKEN`, `AUTH_SECRET`, `FRAPPE_API_KEY`/`FRAPPE_API_SECRET`, `IRP_USERNAME`/`IRP_PASSWORD`, `SENTRY_AUTH_TOKEN`, `VAPID_PRIVATE_KEY`. Rotation script (`scripts/rotate-secrets.sh`) generates a checklist PR.
- **No prod deploys on Friday** — enforce via `on.push.branches: [main]` + a workflow step `if: github.event.head_commit.timestamp < ... fail`. Or simpler: discipline + commit hook reminder.
- **OIDC over long-lived tokens**: where possible, use GitHub OIDC to assume Vercel/Render roles; eliminates static secrets for deploy steps.
- **Status checks**: `lint`, `typecheck`, `test`, `e2e`, `build` — all required to merge.

## 15. Observability — Sentry, Vercel Analytics, Logtail/Axiom

One pane: errors in Sentry, perf in Vercel, structured logs in Logtail/Axiom (pick one).

- **Sentry — Next.js**: `pnpm dlx @sentry/wizard@latest -i nextjs` writes `instrumentation-client.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`. SDK `@sentry/nextjs@^9` for Next 15 (https://docs.sentry.io/platforms/javascript/guides/nextjs/).
- **Tracing**: `tracesSampleRate: 0.1` in prod, `1.0` in dev. Set `release: process.env.VERCEL_GIT_COMMIT_SHA`. Source maps upload via the wizard-installed Webpack plugin.
- **Sentry Logs**: `enableLogs: true`; replace `console.log` with `Sentry.logger.info("invoice.irn.requested", { invoiceId, attempt })` — structured, queryable, attached to the active trace (https://docs.sentry.io/platforms/javascript/guides/nextjs/logs/).
- **Sentry — FastAPI**: `sentry-sdk[fastapi]>=2`; `sentry_sdk.init(dsn=..., traces_sample_rate=0.2, environment=ENV, release=GIT_SHA, integrations=[FastApiIntegration(), StarletteIntegration()])`. Tag every span with `invoice_id` and `doc_type` for cross-runtime correlation.
- **Vercel Analytics + Speed Insights**: `@vercel/analytics/react` and `@vercel/speed-insights/next` mounted in `app/layout.tsx`; zero-config Web Vitals.
- **Structured logs via Vercel Log Drains**: forward Vercel function logs to Logtail (Better Stack) — SQL-queryable, ~$25/mo for our volume (https://eastondev.com/blog/en/posts/dev/20251220-nextjs-production-monitoring/). Axiom is a fine alternative with deeper analytical queries; choose Logtail for Heroku-like UX, Axiom for OLAP-style log analytics. Budget assumes Logtail.
- **Log shape**: every server-side log is JSON `{ ts, level, msg, request_id, user_id, org_id, doc_type, doc_id, ...meta }`. A small `logger.ts` wraps Sentry.logger + console.
- **Alerts**: Sentry rules for new error types, error-rate > 1 % over 5 min, performance regressions > 30 % p95. Slack or email-only — no PagerDuty for solo team.
- **Dashboards**: pin three saved Sentry queries — "IRP failures last 24h", "Webhook signature failures", "PDF render p95". Vercel Analytics dashboard shared with the accountant for "is the site up".
- **Frappe**: Frappe Cloud ships its own error log; mirror critical events into our Sentry via a custom `frappe.log_error` wrapper that POSTs to a Sentry HTTP endpoint when `severity >= error`.

## 16. Conventional Commits + versioning — Changesets

Solo + AI agents → automate enough that commit messages and changelogs stay clean, but don't over-engineer releases.

- **Conventional Commits 1.0**: `feat:`, `fix:`, `chore:`, `refactor:`, `docs:`, `test:`, `perf:`, `ci:`, `build:`. Breaking changes use `!` (`feat!: drop legacy invoice numbering`) (https://www.conventionalcommits.org/en/v1.0.0/).
- **Enforcement**: `commitlint` + `husky` pre-commit hook OR Biome's `useExhaustiveDependencies` (Biome v2 lint). Local script: `pnpm dlx commitlint --from=HEAD~1`.
- **Versioning tool: Changesets** (`@changesets/cli`) — native monorepo support, decouples version bumps from commit messages, lets us batch fixes into a single weekly release (https://www.lirantal.com/blog/introducing-changesets-simplify-project-versioning-with-semantic-releases).
- **Why not semantic-release**: no native monorepo story; would force us to bump every package on every commit. Changesets gives us per-package semver while staying simple.
- **Workflow**: `pnpm dlx changeset` after each PR to add a `.changeset/<random>.md` capturing scope + bump level → on `main`, the Changesets GitHub Action opens a "Version Packages" PR aggregating bumps → merging that PR publishes (or just tags, since we don't publish to npm) and writes per-package `CHANGELOG.md`.
- **No npm publish initially** — we are private. Use Changesets only for version + changelog generation; deploy is decoupled via the GitHub Actions workflows in §14.
- **Tag scheme**: `web@1.4.0`, `pdf-svc@0.7.2`, `erpnext-custom@0.3.0` — Changesets writes per-package tags automatically.
- **Release notes**: Changesets concatenates per-PR descriptions into `CHANGELOG.md`; copy to `/docs/releases/<date>.md` for the CEO-facing weekly demo log.
- **Hotfix**: cherry-pick to a `hotfix/*` branch; add a `patch` changeset; merge → version PR → deploy. Same pipeline, no special path.
- **Avoid**: `release-please` (more Google-flavored, less monorepo-clean for our stack); manual bumping (drifts within two months for a solo team).

---

## Quick reference — pinned versions (May 2026)

| Tool | Pin | Notes |
|---|---|---|
| Node | 20 LTS / 22 LTS | 22 preferred for `--experimental-https` |
| pnpm | 9.15.x | `packageManager` field |
| Next.js | 15.x | PPR experimental; 16 brings cacheComponents stable |
| React | 19.x | Required by shadcn v3 / Next 15+ |
| Tailwind CSS | 4.1.x | `@tailwindcss/postcss` plugin |
| shadcn CLI | latest (4.x line) | registry-based |
| Auth.js | 5.x | `next-auth@^5` + `@auth/pg-adapter` |
| Zod | 3.24+ (or 4 stable) | `safeParse` everywhere |
| BullMQ | 5.x | with `ioredis` 5 |
| Vercel Blob SDK | >= 2.3 | private storage |
| WeasyPrint | 68.x | Python 3.13 slim |
| FastAPI | 0.115+ | Uvicorn 0.32+ |
| Sentry SDKs | `@sentry/nextjs@^9`, `sentry-sdk[fastapi]>=2` | wizard-installed |
| Vitest | 2.x | projects config |
| Playwright | 1.50+ | trace + golden snapshots |
| Biome | 2.x | nested config support |

All pins live in `package.json` / `requirements.txt`; CI fails on `pnpm outdated --recursive --long` drift > 1 minor for any "critical" dep.
