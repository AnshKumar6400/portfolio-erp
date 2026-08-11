# ADR-011 — File-as-Default + DB-Override for Company Config

| Field | Value |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-05-09 |
| **Deciders** | Aditya Chilka (CEO) |
| **Links** | [development-plan.md §2](../development-plan.md) · [SPRINT_01](../sprints/SPRINT_01.md) · [ADR-006](ADR-006-shared-postgres.md) · [ADR-008](ADR-008-zod-at-boundaries.md) · [ADR-010](ADR-010-append-only-audit-log.md) · [admin-settings-ui spec](../admin-settings-ui.md) |

---

## Context

`/config/company.json` is the source of truth for all Caropet entity data: legal name, GSTIN, PAN, registered address, bank details, branding, document series, fiscal policy, GST rates, HSN/SAC defaults, and compliance settings. Every module reads from this file — no hard-coded values anywhere in source code.

As the system matures, the CEO needs to edit some of these values through a UI without a code deploy:
- Bank account details when a second account is opened.
- Document series `nextSeq` when migrating opening balances.
- LUT ARN and validity dates after annual RFD-11 renewal.
- Logo path if branding is updated.
- `eInvoiceApplicable` flag when AATO threshold is crossed.
- `lutArn` / `lutValidFrom` / `lutValidTo` after each annual renewal.

However, not all fields should be UI-editable. CIN, PAN, and GSTIN are legal entity identifiers that change rarely and, when they do, require a developer to coordinate with ERPNext re-seeding and downstream system updates. Allowing casual UI edits is a compliance risk.

---

## Decision

Implement a **file-as-default + DB-override** pattern:

1. `config/company.json` remains the **static default** — all values are valid without any DB row. The `packages/company-config` accessor reads this file at startup and exports typed accessors.
2. An `app_company_config` Postgres table stores **overrides only** — only fields explicitly changed via the Settings UI. Schema:

   | Column | Type | Description |
   |---|---|---|
   | `org_id` | `BIGINT NOT NULL` | Tenant scope per [ADR-009](ADR-009-org-id-from-day-1.md) |
   | `config_key` | `VARCHAR(120) NOT NULL` | Dot-path key e.g. `banking.primary.accountNumber` |
   | `config_value_json` | `JSONB NOT NULL` | New value as JSON (string, number, object) |
   | `updated_at` | `TIMESTAMPTZ NOT NULL` | UTC timestamp of last change |
   | `updated_by` | `VARCHAR(120) NOT NULL` | Email of the user who made the change |
   | Primary key | `(org_id, config_key)` | One override row per key per tenant |

3. At runtime, `getCompanyConfig(orgId)` merges file defaults with DB overrides — DB overrides take precedence. If no DB row exists for a key, the file value is used.
4. Every DB override write is also logged to `app_audit_log` ([ADR-010](ADR-010-append-only-audit-log.md)) with `before_json` and `after_json`.
5. The Settings UI ([admin-settings-ui spec](../admin-settings-ui.md)) exposes only a curated set of fields; CIN, PAN, GSTIN, and `documentSeries` prefixes are **read-only** in the UI.

---

## Rationale

**Why keep `company.json` at all:**

- The file is the bootstrap record. On a fresh deploy or new Frappe bench, `company.json` alone is sufficient to seed the entire system — no DB migration or manual data entry needed. Disaster recovery is deterministic.
- The file is version-controlled (via `company.example.json` in the repo — the real file is gitignored). Changes to legal entity fields are tracked in git with a developer commit message explaining the change.
- The file serves as documentation of the company's legal state — readable without a DB connection.

**Why add DB overrides:**

- The CEO should not need a developer to change the bank account, update the LUT ARN, or flip `eInvoiceApplicable`. These are operational changes, not code changes.
- File edits require a Vercel rebuild + Frappe Cloud config reload for changes to take effect. A DB override is live immediately on the next request.
- DB overrides are audited via `app_audit_log` with actor identity, timestamp, and before/after diff. A file edit has no audit trail accessible to the accountant.
- The override table is a simple key-value store. Adding new config fields to `company.json` requires no schema migration to `app_company_config`.

**Merge logic:**

```
getCompanyConfig(orgId) =
  deepMerge(
    parseCompanyJson(),           // file: all fields as baseline
    getDbOverrides(orgId)         // db: only overridden keys, keyed by dot-path
  )
```

The merge applies per dot-path key. A DB override for `banking.primary.accountNumber` replaces only that field; all other `banking.primary.*` fields continue to use the file value. This avoids partial-override states where a section is half file, half DB in unexpected ways.

**Read-only fields in Settings UI:**

| Field | Reason for developer-only change |
|---|---|
| `legalEntity.cin` | Requires MCA filing; affects ERPNext company record seed |
| `legalEntity.pan` | Requires IT department update; affects all TDS filings |
| `gst.gstin` | Requires GSTN change; affects every invoice, IRN, and GSTR |
| `fiscalPolicy.fyStart` / `fyEnd` | Affects document series reset logic; requires migration |
| `documentSeries.*.prefix` | Changing mid-FY breaks invoice numbering continuity |
| `documentSeries.*.padding` | Same — affects all historical document number formatting |

All other fields are editable by the CEO via Settings UI, validated by Zod schemas from `@rapidcircuitry/gst` ([ADR-008](ADR-008-zod-at-boundaries.md)) before any DB write.

---

## Consequences

**Positive**
- Fresh deploys and disaster recovery are fully deterministic from `company.json` alone.
- CEO can update operational config without a developer or a deploy; changes take effect immediately.
- Every config change is audited with before/after diff in `app_audit_log`.
- Legal entity fields are protected from accidental UI edits.

**Negative / Risks**
- Two sources of truth require `getCompanyConfig()` to be the single access point — no module reads `company.json` directly. Enforced by making the raw file path private to `packages/company-config` with no re-export.
- If a developer updates `company.json` while a DB override exists for the same key, the DB override silently wins. Mitigated by the Settings UI showing both the file default and the active override side-by-side, with a "Reset to file default" action that deletes the DB row.

---

## Alternatives Considered

| Option | Why rejected |
|---|---|
| DB only (no file) | Bootstrap requires a DB seed step; disaster recovery needs DB restore before app can start; no git-tracked legal entity record |
| File only (no DB override) | CEO cannot change operational config without a developer and a deploy; no audit trail on file edits accessible to accountant |
| Environment variables for overrides | Not suitable for structured nested config; hard to audit; not UI-editable |
| ERPNext Company DocType as config | Frappe ORM only; no Zod validation; API call per field; doesn't cover app-layer config (branding, document series, LUT tracking) |
