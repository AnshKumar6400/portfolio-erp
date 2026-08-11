# @rapidcircuitry/web

Caropet / RAPID CIRCUITRY in-house accounting and projects SaaS — the **Next.js 16** frontend and primary application layer.

Sits on top of a Supabase-hosted Postgres database (Drizzle ORM, `app_*` table prefix) and optionally syncs with a Frappe/ERPNext backend. Auth is email OTP via Auth.js v5 + Resend. PDF generation is delegated to `apps/pdf-svc` (FastAPI + WeasyPrint).

---

## Tech stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 — App Router, RSC, Server Actions, Turbopack |
| UI runtime | React 19 — concurrent, Actions, `useOptimistic` |
| Language | TypeScript 5.7 strict |
| Styling | Tailwind CSS v4 (`@theme` CSS vars, no `tailwind.config.js`) |
| Components | shadcn/ui primitives + `@rapidcircuitry/ui` business components |
| Auth | Auth.js v5 — email OTP (Resend) + `DEV_OTP_BYPASS` |
| ORM | Drizzle ORM — `app_*` schema, Postgres |
| Validation | Zod at every system boundary |
| Client state | TanStack Query v5 (server state), Zustand v5 (UI state) |
| Push | Web Push (VAPID) via `web-push` + `next-pwa` service worker |
| Email | Resend for transactional email |
| Monitoring | Sentry for error tracking |
| Linter | Biome (replaces ESLint + Prettier) |
| Tests | Vitest (unit), Playwright (E2E) |

---

## Local development

### Prerequisites

- Node.js 22+ and pnpm 9+
- Postgres 16 (Docker or local)
- A Resend account (for sending OTP emails)

### Setup

```bash
# 1. Install all workspace dependencies from repo root
pnpm install

# 2. Copy and populate env
cp apps/web/.env.example apps/web/.env.local
# See "Environment variables" section below for all required values

# 3. Start Postgres (Docker example)
docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres --name rc-pg postgres:16

# 4. Generate and apply Drizzle migrations
pnpm --filter @rapidcircuitry/web db:generate
pnpm --filter @rapidcircuitry/web db:migrate

# 5. Seed the Caropet org row from /config/company.json
pnpm --filter @rapidcircuitry/web db:seed

# 6. Install remaining shadcn primitives (one-time setup)
cd apps/web
pnpm dlx shadcn@latest add table dialog dropdown-menu sheet sidebar \
  navigation-menu toast badge separator switch select textarea checkbox \
  radio-group calendar popover command form alert skeleton tabs

# 7. Start the dev server (Turbopack)
pnpm dev
# → http://localhost:3000
```

### Database commands

```bash
pnpm --filter @rapidcircuitry/web db:generate   # generate migration from schema changes
pnpm --filter @rapidcircuitry/web db:migrate    # apply pending migrations
pnpm --filter @rapidcircuitry/web db:push       # push schema directly (dev only, no migration file)
pnpm --filter @rapidcircuitry/web db:studio     # open Drizzle Studio at http://localhost:4983
pnpm --filter @rapidcircuitry/web db:seed       # seed org config and demo data
```

---

## Environment variables

All variables are validated at startup via `src/lib/env.ts` (Zod). Missing required vars cause a hard crash with a descriptive error.

### Auth

| Variable | Required | Description |
|----------|----------|-------------|
| `AUTH_SECRET` | ✓ | Random 32-byte secret — `openssl rand -base64 32` |
| `AUTH_URL` | ✓ | Full public URL, e.g. `https://app.rapidcircuitry.com` |
| `DEV_OTP_BYPASS` | dev | Set to e.g. `123456` to skip email OTP in development/staging |

### Database

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | ✓ | Postgres connection string, e.g. `postgresql://user:pw@host:5432/db` |

### Email (Resend)

| Variable | Required | Description |
|----------|----------|-------------|
| `RESEND_API_KEY` | ✓ | Resend API key for sending OTP emails |
| `EMAIL_FROM` | ✓ | Sender address, e.g. `noreply@rapidcircuitry.com` |

### Web Push (VAPID)

| Variable | Required | Description |
|----------|----------|-------------|
| `VAPID_PUBLIC_KEY` | ✓ | Generate with `npx web-push generate-vapid-keys` |
| `VAPID_PRIVATE_KEY` | ✓ | (same command) |
| `VAPID_SUBJECT` | ✓ | `mailto:admin@rapidcircuitry.com` |

### Frappe / ERPNext integration

| Variable | Required | Description |
|----------|----------|-------------|
| `FRAPPE_URL` | ✓ | Frappe Cloud base URL, e.g. `https://rc.frappe.cloud` |
| `FRAPPE_API_KEY` | ✓ | From Frappe → Settings → API Access |
| `FRAPPE_API_SECRET` | ✓ | (same) |
| `FRAPPE_WEBHOOK_SECRET` | ✓ | ≥16 chars — shared HMAC secret with ERPNext webhooks |

### PDF service

| Variable | Required | Description |
|----------|----------|-------------|
| `PDF_SVC_URL` | ✓ | Internal URL of `apps/pdf-svc`, e.g. `http://pdf-svc:8000` |

### Company config

| Variable | Default | Description |
|----------|---------|-------------|
| `COMPANY_CONFIG_SOURCE` | `hybrid` | `file` \| `db` \| `hybrid` |
| `COMPANY_CONFIG_PATH` | `/config/company.json` | Absolute path to the company JSON file |

### Monitoring

| Variable | Required | Description |
|----------|----------|-------------|
| `SENTRY_DSN` | opt | Sentry project DSN |
| `NEXT_PUBLIC_SENTRY_DSN` | opt | Same value — exposed to the client bundle |

---

## Auth flow

1. User navigates to `/login`, enters their email, and submits the form.
2. `sendOtpAction` (Server Action) generates a 6-digit OTP, stores a hashed token in `app_otp_tokens`, and sends the code via Resend.
3. User is redirected to `/verify?email=<address>`.
4. User enters the code. `verifyOtpAction` looks up the token, checks expiry (10 min), and calls `signIn('credentials', ...)` via Auth.js.
5. Auth.js issues a JWT session cookie. Middleware redirects authenticated requests away from `/login`.

**Development shortcut:** Set `DEV_OTP_BYPASS=123456` in `.env.local`. Any code matching this value bypasses the DB token lookup.

---

## Directory structure

```
apps/web/
├── src/
│   ├── app/
│   │   ├── (auth)/                 # Unauthenticated routes
│   │   │   ├── login/page.tsx      # Email entry form
│   │   │   └── verify/page.tsx     # OTP entry form
│   │   ├── (app)/                  # Authenticated routes (see Routes table)
│   │   │   ├── layout.tsx          # AppShell — sidebar + header
│   │   │   ├── dashboard/
│   │   │   ├── sales/              # invoices, proformas, quotations
│   │   │   ├── customers/
│   │   │   ├── vendors/
│   │   │   ├── items/
│   │   │   ├── payments/
│   │   │   ├── purchase-orders/
│   │   │   ├── vendor-bills/
│   │   │   ├── bank-reconcile/
│   │   │   ├── gst/
│   │   │   ├── approvals/
│   │   │   ├── portal/             # ca/, customer/, vendor/
│   │   │   └── settings/           # company, gst, banking, branding, …
│   │   ├── api/
│   │   │   ├── auth/[...nextauth]/ # Auth.js route handler
│   │   │   ├── health/             # Liveness probe
│   │   │   ├── vendors/[id]/       # REST endpoint for vendor detail
│   │   │   └── webhooks/
│   │   │       ├── frappe/         # Frappe → Next.js signed webhooks
│   │   │       └── push-subscribe/ # Web Push subscription registration
│   │   ├── layout.tsx              # Root layout — ThemeProvider, Sentry
│   │   └── page.tsx                # Root redirect to /dashboard
│   ├── components/
│   │   ├── masters/                # CustomerForm, VendorForm, ItemForm
│   │   ├── sales/                  # SalesDocForm (invoice/proforma/quotation)
│   │   ├── shared/                 # HSNPicker, GSTINInput, AmountDisplay, …
│   │   └── layout/                 # AppSidebar, AppHeader, PageContainer
│   ├── server/
│   │   ├── actions/                # Server Actions (mutations)
│   │   ├── queries/                # RSC data-fetching functions
│   │   └── schemas/                # Shared Zod schemas for actions + queries
│   ├── db/
│   │   ├── schema/                 # Drizzle table definitions (app_* prefix)
│   │   ├── migrations/             # Generated SQL migrations
│   │   └── seed.ts                 # Demo-data seeder
│   ├── lib/
│   │   ├── auth.ts                 # Auth.js config, requireRole()
│   │   ├── db.ts                   # Drizzle client singleton
│   │   ├── env.ts                  # Zod env schema — crashes on missing vars
│   │   ├── logger.ts               # Pino logger
│   │   ├── push.ts                 # Web Push send helper
│   │   ├── frappe-client.ts        # Frappe REST client with auth headers
│   │   ├── company-config.ts       # Thin wrapper over @rapidcircuitry/company-config
│   │   ├── bank-csv-parser.ts      # CSV → BankTransaction[] parser
│   │   └── utils.ts                # cn(), misc helpers
│   ├── hooks/
│   │   ├── useCompany.ts           # Client hook — reads company config
│   │   └── useApprovals.ts         # Pending approval count
│   └── types/
│       └── next-auth.d.ts          # Session type augmentation (role field)
├── public/
│   ├── manifest.json               # PWA manifest
│   ├── sw.js                       # Service worker (next-pwa generated)
│   ├── icons/                      # PWA icons (72–512 px PNG)
│   └── branding/                   # logo.png, logo-fallback.png
├── e2e/                            # Playwright E2E specs
├── middleware.ts                   # Security headers, auth gate
├── next.config.ts
├── drizzle.config.ts
└── vercel.json                     # bom1 region, function memory/duration
```

---

## Routes

### Auth routes

| Route | Description |
|-------|-------------|
| `/login` | Email entry — sends OTP via Resend |
| `/verify` | OTP entry — completes Auth.js sign-in |

### App routes (all require authentication)

| Route | Description | Min role |
|-------|-------------|----------|
| `/dashboard` | KPI cards, recent activity | all |
| `/sales` | Sales overview hub | sales, accountant, CEO |
| `/sales/invoices` | Tax invoice list | sales, accountant, CEO |
| `/sales/invoices/new` | Create tax invoice | sales, accountant |
| `/sales/invoices/[id]` | Invoice detail + PDF download | sales, accountant, CEO |
| `/sales/proformas` | Proforma invoice list | sales, accountant, CEO |
| `/sales/proformas/new` | Create proforma | sales, accountant |
| `/sales/proformas/[id]` | Proforma detail | sales, accountant, CEO |
| `/sales/quotations` | Quotation list | sales, accountant, CEO |
| `/sales/quotations/new` | Create quotation | sales, accountant |
| `/sales/quotations/[id]` | Quotation detail | sales, accountant, CEO |
| `/customers` | Customer master list | sales, accountant, CEO |
| `/customers/new` | Create customer | sales, accountant |
| `/customers/[id]` | Customer detail + edit | sales, accountant |
| `/vendors` | Vendor master list | accountant, CEO |
| `/vendors/new` | Create vendor | accountant |
| `/vendors/[id]` | Vendor detail + edit | accountant, CEO |
| `/items` | Item / SKU master list | all internal |
| `/items/new` | Create item | accountant, PM |
| `/items/[id]` | Item detail + edit | accountant, PM |
| `/payments` | Payment receipts list | accountant, CEO |
| `/purchase-orders` | PO list | accountant, PM, CEO |
| `/vendor-bills` | Vendor bill list | accountant, CEO |
| `/bank-reconcile` | Bank statement reconciliation | accountant, CEO |
| `/gst` | GST returns dashboard | accountant, CA, CEO |
| `/approvals` | Pending approval queue | all (own approvals) |
| `/portal/ca` | CA portal — GST, TDS, audit | CA |
| `/portal/customer` | Customer self-service portal | customer |
| `/portal/vendor` | Vendor self-service portal | vendor |
| `/settings` | Settings hub | CEO |
| `/settings/company` | Legal entity + address | CEO |
| `/settings/gst` | GST config — GSTIN, e-invoice toggle | CEO |
| `/settings/banking` | Bank account details | CEO |
| `/settings/branding` | Logo, primary color | CEO |
| `/settings/contact` | Contact details | CEO |
| `/settings/defaults` | Default HSN/SAC, payment terms | CEO |
| `/settings/numbering` | Document series config | CEO |
| `/settings/tax` | Tax slab overrides | CEO |
| `/settings/letterhead` | PDF letterhead preview | CEO |
| `/settings/users` | User management + role assignment | CEO |
| `/settings/api-keys` | Internal API key management | CEO |
| `/settings/opening-balances` | Opening balance entry | accountant, CEO |

### API routes

| Route | Method | Description |
|-------|--------|-------------|
| `/api/auth/[...nextauth]` | GET/POST | Auth.js handler — sign in, sign out, session |
| `/api/health` | GET | Liveness probe — returns `200 OK` with git SHA |
| `/api/vendors/[id]` | GET | Vendor JSON for client-side lookups |
| `/api/webhooks/frappe` | POST | HMAC-verified Frappe event dispatch |
| `/api/webhooks/push-subscribe` | POST | Register Web Push subscription |
| `/api/test/seed` | POST | Demo seed endpoint (disabled in production) |

---

## Server Actions

All mutations go through typed Server Actions in `src/server/actions/`. Every action validates input with Zod and calls `requireRole()` before touching the database.

| File | Actions |
|------|---------|
| `auth-otp.ts` | `sendOtpAction`, `verifyOtpAction` |
| `customers.ts` | `createCustomerAction`, `updateCustomerAction`, `deleteCustomerAction` |
| `vendors.ts` | `createVendorAction`, `updateVendorAction`, `deleteVendorAction` |
| `items.ts` | `createItemAction`, `updateItemAction`, `deleteItemAction` |
| `invoices.ts` | `createInvoiceAction`, `submitInvoiceAction`, `cancelInvoiceAction` |
| `sales-docs.ts` | `createSalesDocAction`, `updateSalesDocAction`, `deleteSalesDocAction`, `submitSalesDocAction` |
| `purchase-orders.ts` | `createPurchaseOrderAction`, `submitPurchaseOrderAction` |
| `vendor-bills.ts` | `createVendorBillAction`, `matchVendorBillAction` |
| `bank-reconcile.ts` | `importBankStatementAction`, `reconcileTransactionAction`, `unmatchTransactionAction` |
| `approvals.ts` | `approveDocAction`, `rejectDocAction` |
| `company-settings.ts` | `updateCompanySettingsAction` (CEO only) |

---

## Server Queries

Read-only data fetching functions used directly in RSC `page.tsx` files:

| File | Key exports |
|------|-------------|
| `queries/dashboard.ts` | `getDashboardKpis`, `getRecentActivity` |
| `queries/customers.ts` | `listCustomers`, `getCustomerById` |
| `queries/vendors.ts` | `listVendors`, `getVendorById` |
| `queries/items.ts` | `listItems`, `getItemById` |
| `queries/sales-docs.ts` | `listSalesDocs`, `getSalesDocById`, `getSalesDocLineItems` |
| `queries/purchase-orders.ts` | `listPurchaseOrders`, `getPurchaseOrderById` |
| `queries/vendor-bills.ts` | `listVendorBills`, `getVendorBillById` |
| `queries/bank-reconcile.ts` | `listBankTransactions`, `getReconciliationSummary` |
| `queries/company-settings.ts` | `getCompanySettings` |
| `queries/document-sequence.ts` | `getNextDocNumber` |

---

## Roles and access

| Role | Scope |
|------|-------|
| `CEO` | Full access — all routes and mutations including settings |
| `accountant` | Full financials — invoices, payments, reconciliation, GST |
| `PM` | Items, purchase orders, project-related views |
| `sales` | Sales docs (invoices, proformas, quotations), customers |
| `engineer` | Read-only access to project and item data |
| `CA` | CA portal only — GST returns, TDS, audit-trail views |
| `customer` | Customer portal only — their own invoices and payments |
| `vendor` | Vendor portal only — their own POs and bills |

Role enforcement: `requireRole(roles)` in `src/lib/auth.ts` — throws a 403-compatible error if the session role is not in the allowed list. Called at the top of every Server Action and RSC query.

---

## Company configuration

`/config/company.json` (repo root, gitignored) is the source of truth for legal entity, GSTIN, bank details, document series, and branding. `src/lib/company-config.ts` wraps `@rapidcircuitry/company-config`.

Resolution order (`COMPANY_CONFIG_SOURCE`):

| Value | Behaviour |
|-------|-----------|
| `file` | Read the JSON file only (dev) |
| `db` | Read only from `app_org_config_override` DB rows |
| `hybrid` *(default)* | File as base; DB rows override per key at runtime |

Updates go through `updateCompanySettingsAction` (CEO role only), which deep-merges into the DB override table.

---

## Brand assets

Replace the placeholder PWA icons in `public/icons/` with proper RC brand icons at sizes 72/96/128/144/152/192/384/512 px (PNG, transparent background). Generate from the master logo using `pwa-asset-generator`. Copy the master logo to:

- `public/branding/logo.png` — used by `Logo.tsx` and the PDF letterhead pipeline
- `public/branding/logo-fallback.png` — monochrome fallback

---

## Testing

```bash
# Type check
pnpm --filter @rapidcircuitry/web typecheck

# Unit tests (Vitest)
pnpm --filter @rapidcircuitry/web test
pnpm --filter @rapidcircuitry/web test:watch
pnpm --filter @rapidcircuitry/web test:coverage   # target 80%+

# E2E tests (Playwright)
pnpm --filter @rapidcircuitry/web e2e             # headless
pnpm --filter @rapidcircuitry/web e2e:ui          # Playwright UI mode
pnpm --filter @rapidcircuitry/web e2e:headed      # headed Chrome

# Build verification
pnpm --filter @rapidcircuitry/web build
```

E2E specs live in `e2e/`. They expect a running dev server at `http://localhost:3000` and a seeded database. Set `DEV_OTP_BYPASS=123456` in `.env.local` so E2E tests can complete the auth flow without a real email.

---

## Vercel deployment

| Setting | Value |
|---------|-------|
| Project | `rapidcircuitry/rapidcircuitry-erp` |
| Framework | Next.js (auto-detected) |
| Root directory | `apps/web` |
| Build command | `pnpm build` |
| Install command | `pnpm install --frozen-lockfile` |
| Node.js version | 24.x |
| Region | `bom1` (Mumbai) |

All environment variables listed above must be set in the Vercel dashboard under the project's environment variable settings (Production + Preview).

The `vercel.json` at `apps/web/` configures the `bom1` region and function memory/duration overrides for the PDF generation and webhook routes.

---

## Webhook integration

Frappe/ERPNext sends HMAC-SHA256 signed events to `POST /api/webhooks/frappe`. The handler is built with `@rapidcircuitry/webhooks` — see that package's README for the full event catalog.

The signature is verified against the raw request body using `FRAPPE_WEBHOOK_SECRET`. Never expose this secret; rotate it immediately if suspected compromised.

---

## Indian compliance notes

- Dates display as `dd MMM yyyy` (e.g. `09 May 2026`); stored as `yyyy-MM-dd` ISO strings.
- INR formatted with en-IN locale (lakh/crore grouping) plus the `₹` symbol via `formatPaiseToINR`.
- GSTIN format enforced at form level; checksum + state-code consistency live in `@rapidcircuitry/gst`.
- HSN/SAC defaults loaded from `defaults.hsnCodes` in `company.json`.
- All 37 Indian states and UTs (plus special code 97) are enumerated in `StateSelect`.
- E-invoice IRP toggle is controlled by `gst.eInvoiceApplicable` in `company.json`.
- Tax computation (CGST/SGST vs IGST) uses `@rapidcircuitry/gst/tax-calc`; currency is always `bigint` paise internally to prevent float drift.

---

## Code conventions

- **Immutability** — never mutate objects in place; always return new copies.
- **No comments explaining what** — name things so the code is self-explanatory; only comment the *why* when non-obvious.
- **File size** — target ≤ 400 lines per file; hard max 800. Extract utilities aggressively.
- **Server vs client** — all data mutations are Server Actions; all data reads in RSC are bare `async` functions (no `useEffect` fetching).
- **Zod everywhere** — validate at every boundary: Server Actions, API routes, env vars, webhook payloads.
- **Biome** for lint and format — run `pnpm lint` before committing. CI enforces this.
