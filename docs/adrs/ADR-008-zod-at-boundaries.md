# ADR-008 — TypeScript Strict + Zod at IO Boundaries

| Field | Value |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-05-09 |
| **Deciders** | Aditya Chilka (CEO) |
| **Links** | [development-plan.md §6](../development-plan.md) · [SPRINT_01](../sprints/SPRINT_01.md) · [ADR-004](ADR-004-authjs-email-otp.md) · [ADR-005](ADR-005-nic-irp-only.md) · [admin-settings-ui spec](../admin-settings-ui.md) |

---

## Context

The system processes financial data: invoices, tax amounts, GSTIN numbers, IRN responses from NIC IRP, bank statement CSV rows, Frappe webhook payloads, and Auth.js session tokens. A data corruption bug in any of these paths — wrong GSTIN on an invoice, truncated amount-in-words, a bad IRN rejected by the tax authority — has real financial and compliance consequences that cannot be undone by a code fix alone.

TypeScript provides compile-time type safety within the codebase, but offers zero protection at runtime IO boundaries:
- REST responses from Frappe (shape can change silently on ERPNext upgrades).
- NIC IRP API responses (government API with infrequent but undocumented breaking changes).
- Kotak bank statement CSV rows (column order or format may drift between bank portal versions).
- Auth.js JWT payloads (custom claims we add for `org_id` and `role`).
- User form submissions (amount fields, GSTIN input, HSN codes, dates).

---

## Decision

- Enable **TypeScript strict mode** (`"strict": true`) in all `tsconfig.json` files across the monorepo from day 0. No `@ts-ignore` without a comment explaining why.
- Use **Zod** for runtime validation at every IO boundary: Frappe API responses, IRP API responses, bank CSV rows, webhook payloads, form submissions, and JWT custom claims.
- The `packages/gst` package exports Zod schemas for all GST-specific formats (GSTIN pattern, HSN/SAC codes, IRN format, place-of-supply codes) under the name `@rapidcircuitry/gst`. These are the canonical validators referenced throughout the codebase and in the [admin-settings-ui spec](../admin-settings-ui.md).
- Use Zod `.parse()` (throws on failure) at hard entry points; `.safeParse()` where graceful degradation is needed (e.g., bank CSV rows with optional fields).

---

## Rationale

**Why strict TypeScript alone is insufficient:**

TypeScript types are erased at runtime. A Frappe API response typed as `{ gstin: string; amount: number }` may at runtime return `{ gstin: null; amount: "18000.00" }` if an ERPNext upgrade changes a field's nullability or serializes decimals as strings. Without runtime validation, this silently produces `NaN` in a tax calculation or `null` in a PDF field — and the error surfaces only when someone notices the wrong number on a sent invoice, potentially after it has been filed in GSTR-1.

**Why Zod specifically:**

- Zod schemas are TypeScript types: `z.infer<typeof FrappeInvoiceSchema>` produces the correct TypeScript type for downstream code. There is no schema-to-type drift.
- The same schema validates at runtime and types at compile time. Alternatives (io-ts, runtypes) require more boilerplate; Yup is not TypeScript-first.
- Zod's `.transform()` handles coercions inline: `z.string().transform(s => parseFloat(s))` converts Frappe's decimal strings to numbers at the boundary, so the rest of the codebase works with correct types.
- Error messages from `.safeParse()` include the exact field path and expected type, making IO mismatch debugging fast.
- Zod is the de facto standard in the Next.js/React ecosystem (used by shadcn form validation, tRPC, Next.js route handler examples); it reduces onboarding friction.

**Canonical GST validators in `@rapidcircuitry/gst`:**

These schemas are defined once and imported everywhere:

| Schema | Rule |
|---|---|
| `GstinSchema` | Regex `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$` + state code cross-check |
| `HsnSacSchema` | 4, 6, or 8 digit HSN; known SAC codes from `@rapidcircuitry/gst/sac-list` |
| `IrnSchema` | 64-character hex string (NIC IRP IRN format) |
| `PlaceOfSupplySchema` | 2-digit state code, valid values 01–38 |
| `AmountSchema` | `z.number().nonnegative().multipleOf(0.01)` — rejects negative amounts, enforces 2dp |
| `TaxRateSchema` | `z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18), z.literal(28)])` |

---

## Consequences

**Positive**
- Runtime data corruption at IO boundaries is caught immediately with a structured error, not silently propagated to a PDF or a GSTR filing.
- TypeScript strict catches null-safety bugs (unhandled `null` GSTIN, missing `org_id` in session) at compile time before they reach production.
- `@rapidcircuitry/gst` schemas are the single source of truth for all GST format validation — referenced directly by [admin-settings-ui spec](../admin-settings-ui.md) for field-level validation rules.
- Zod `.safeParse()` results can be surfaced directly to the user as field-level form errors without a separate error-mapping layer.

**Negative / Risks**
- Zod parse overhead is ~0.1–1 ms per object — negligible for invoice-scale data volumes; not suitable for millions of rows in a tight loop, but that is not a use case here.
- Strict TypeScript requires explicit handling of all `null`/`undefined` paths — adds initial verbosity; pays off in long-term correctness. Non-negotiable for financial software.
- When Frappe or NIC IRP changes their API response shape, the corresponding Zod schema must be updated. Mitigated by configuring Sentry to alert on Zod parse failures in production so API shape drift is caught at first hit, not weeks later.

---

## Alternatives Considered

| Option | Why rejected |
|---|---|
| TypeScript alone (no runtime validation) | No protection at IO boundaries; silent data corruption possible on any external API change |
| io-ts | More boilerplate; functional programming style less familiar; smaller community |
| Yup | Not TypeScript-first; schema and inferred type are separate; weaker type inference |
| runtypes | Smaller community; fewer transform utilities; worse Next.js ecosystem fit |
| Manual validation (hand-rolled checks) | Inconsistent across modules; poor error messages; guaranteed to diverge as codebase grows |
