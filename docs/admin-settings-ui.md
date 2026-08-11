# Admin Settings UI — Spec

**Owner**: apps/web, route `/settings/*`
**Backed by**: `/config/company.json` (file default) + `app_company_overrides` Postgres table (DB override)
**Permission**: `requireRole(["ceo"])` for all writes; `requireRole(["ceo","accountant"])` for read of non-secret tabs.

This is the canonical place where Aditya (CEO) edits every customizable Caropet attribute the SaaS reads. Per CEO directive: **PAN, address, banking, branding, tax rates, doc series — all editable from this UI; no code redeploy required.**

---

## 1 · Architecture: file-as-default + DB-as-override

```
read order  : DB override (app_company_overrides)  →  /config/company.json  →  hard-coded defaults
write target: app_company_overrides (single row, JSONB column)
audit       : every write captured in app_audit_log with before/after diff
```

- The file `company.json` is the *seed* and the *recovery* baseline. We never let the UI write to disk on Vercel (read-only FS); writes go to the DB override row.
- On startup, `packages/company-config` loads the file, queries the override row, deep-merges, and exposes the resolved config to the rest of the app. Frozen at runtime; a "Refresh config" button in Settings invalidates the in-memory cache.
- A "Reset to file defaults" button clears the DB override (with confirmation + audit log entry).

---

## 2 · Sections (one route + tab each)

Route prefix: `/settings`. Each section is a Server Component shell + Client Component form.

| Tab | Route | Editable fields | Notes |
|---|---|---|---|
| **Company** | `/settings/company` | `legalEntity.{name,tradeName,type,cin,pan}`, `registeredAddress.{line1,line2,city,state,stateCode,pincode}`, `contact.{phone,primaryEmail,ceoEmail,website}` | PAN editable per CEO directive |
| **GST** | `/settings/gst` | `gst.{gstin,registrationState,stateCode,registrationType,compositionScheme,lutRequired,lutArn,lutValidFrom,lutValidTo,eInvoiceApplicable,irpProvider,ewayBillEnabled,tdsApplicable}` | `eInvoiceApplicable` once true is a one-way flip — confirmation modal with explicit "Yes, irreversibly enable" |
| **Banking** | `/settings/banking` | `banking.primary.{accountName,bankName,accountNumber,ifsc,accountType,branch,swift}` | Add secondary/EEFC accounts via "+ Add account"; UPI VPA optional |
| **Branding** | `/settings/branding` | `branding.{logoFile,wordmarkText,subtitleText,primaryColor,secondaryColor,accentColor,displayFont,bodyFont,fontFamily,logoSvg}` | Live preview of letterhead PDF; logo uploader writes to Vercel Blob |
| **Fiscal** | `/settings/fiscal` | `fiscalPolicy.{currency,currencySymbol,decimalPlaces,exportCurrencies,fxRateSource}` | FY start/end locked to `04-01`/`03-31` (Indian FY) |
| **Numbering** | `/settings/numbering` | For each `documentSeries.<docType>`: `prefix`, `current`, `nextSeq`, `padding` | Edit `nextSeq` carefully — gaps confuse auditors |
| **Defaults** | `/settings/defaults` | `defaults.{sacCode,gstRates.{services,goods,exportZeroRated},paymentTermsDays,proformaValidityDays,quotationValidityDays}` + `defaults.hsnCodes` (table editor) | |
| **Business Units** | `/settings/business-units` | `businessUnits[]`: code/name/type/revenueRecognition/primarySac/Hsn (CRUD table) | Tied to CoA cost centers in ERPNext |
| **Compliance** | `/settings/compliance` | `compliance.tdsRates.*`, `compliance.ewayBill.interStateThreshold`, `compliance.booksRetentionYears` | Rates editable when CBIC notifications change |
| **API Keys** | `/settings/api-keys` | Frappe API key/secret, NIC IRP creds, Resend, Sentry, Upstash, BLOB tokens, VAPID | Encrypted at rest; secrets masked in UI; rotate button |
| **Users** | `/settings/users` | RBAC: ceo, accountant, project_manager, engineer, sales, vendor_portal, client_portal, ca_readonly | Invite by email (Resend magic-link signup) |
| **Opening balances** | `/settings/opening-balances` | Manual entry table — Account × Debit × Credit; sum-balanced before save | Per CEO directive: defer auto-import; manual UI is canonical for now |
| **Letterhead** | `/settings/letterhead` | Variant picker (minimal / premium / modern); live preview | Variant choice persisted to override |
| **Audit log** | `/settings/audit` | Read-only list of every Settings change + filter by user/date/section | |

---

## 3 · Validation rules (every form)

All forms use shadcn `Form` + `react-hook-form` + Zod resolvers. Reuse these schemas — single source of truth:

- GSTIN — `@rapidcircuitry/gst#validateGstin` (live indicator on input)
- PAN — regex `^[A-Z]{5}\d{4}[A-Z]$`
- IFSC — regex `^[A-Z]{4}0[A-Z0-9]{6}$`
- CIN — regex `^[ULF]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$`
- Pincode — `\d{6}`
- Phone — E.164 `^\+91-?\d{10}$` allowed; auto-normalize
- Hex color — `^#[0-9A-Fa-f]{6}$`
- Email — RFC 5322 via Zod `.email()`
- Number sequence — must be ≥ existing maximum used; warn if gap > 1
- LUT validity — `lutValidFrom < lutValidTo`; warn if expiring within 30 days
- Account number — max 20 alphanumeric; PII masked in display (`****8909`)

Server-side: every Server Action re-validates with the same Zod schema before writing. Reject and show field-level errors on mismatch.

---

## 4 · Audit trail

Every write produces an `app_audit_log` row:

```ts
{
  id: uuid,
  actor_user_id: string,
  actor_role: string,
  action: 'settings.update',
  entity_type: 'company_override',
  entity_id: 'caropet',
  section: 'gst' | 'banking' | ...,
  before: jsonb,    // pre-edit subtree
  after: jsonb,     // post-edit subtree
  diff: jsonb,      // computed via fast-json-patch
  ip: string,
  user_agent: string,
  request_id: string,
  created_at: timestamptz
}
```

Append-only. Never updated, never deleted. Export to S3 Glacier annually per CGST §36 8-year retention. Shown read-only in `/settings/audit`.

---

## 5 · Emergency lockout (super-admin)

A super-admin can disable Settings writes globally without a deploy:

- Env var `SETTINGS_LOCKED=true` short-circuits every Server Action with a 403.
- Surfaced in UI as a banner: "Settings are temporarily locked by super-admin."
- Use case: incident response, mid-audit freeze, suspected compromise.

---

## 6 · Mobile responsive

CEO frequently edits on phone. Each tab:
- Single column on `< sm` (640px); two-column at `≥ md`.
- Sticky save bar at viewport bottom on mobile (Save / Cancel).
- Input types correct (`type="tel"`, `inputmode="numeric"`) for native keyboard.
- Touch targets ≥ 44px (WCAG 2.2 AA).

---

## 7 · Accessibility (WCAG 2.2 AA)

- Every input has a programmatic label (`<label htmlFor>`).
- Errors use `aria-invalid` + `aria-describedby` linked to the message.
- Color is never the only indicator (use icon + text).
- Tab order matches visual order; focus rings visible.
- Forms announce success via `aria-live="polite"` toast.
- Skip-link "Jump to settings content" at top of `/settings/*` layout.

---

## 8 · Test plan (Playwright + Vitest)

- **Vitest**: every Zod schema has a happy-path + each-error-path test (28+ schemas → 60+ unit tests).
- **Playwright**: edit company name → assert live config refresh → assert next invoice header shows new name; flip `eInvoiceApplicable` true → assert confirmation modal → cancel + reopen → finalize → assert audit row.
- **Permission tests**: accountant gets 403 on `POST /api/settings/*`; CEO gets 200.
- **Regression**: snapshot the resolved config object after a representative edit sequence — guard against accidental schema drift.
