# Organization / Customer / Contact model — design

**Date:** 2026-06-02
**Status:** Approved for spec review
**Author:** Aditya + Claude

## Problem

The current data model has the roles inverted. `app_customer` (and `app_supplier`)
hold the full legal/billable identity — `legalName`, `gstin`, `pan`, billing/shipping
addresses, place of supply, credit limit, payment terms — and invoices point at
`app_customer.id`. Meanwhile `app_organization` is only a lightweight "folder"
(`name`, `gstin`, `notes`, `isDefault`) that groups customers and vendors.

The correct model is:

- **Organization** = the legal/billable entity (GSTIN, PAN, addresses, place of supply).
  Invoices bill the organization.
- **Contact** = a person inside an organization (name, email, phone). Contacts are
  just who a document is addressed to.

## Decisions (confirmed with the product owner)

1. **Pre-launch / seed data only.** No production rows to migrate. Tables can be
   reshaped cleanly; the seed is rebuilt.
2. **Multiple contacts per organization.**
3. **Both customers and vendors** get the org→contact split.
4. **Flat organization table.** One `app_organization` row carries shared legal data,
   role flags (`isCustomer` / `isSupplier`), and both customer-specific and
   vendor-specific term groups (nullable). A company that is both is one row.
5. **Contact is required on an invoice/sales document.** You cannot issue a sales
   document for an organization that has no contact.
6. **Single unified "Organizations" section** in the UI, with customer/vendor filters,
   replacing the separate "Customers" and "Vendors" sections. Each organization detail
   page has a Contacts panel.

## Out of scope

- No data migration logic (pre-launch).
- No ERP (Frappe) round-trip changes beyond updating the local sync-queue payloads
  and entity kinds; the worker remains the existing stub.
- No changes to the tenant entity `app_org` (the single-tenant company record).

---

## Data model

### `app_org` — unchanged

The single-tenant company record. Stays exactly as-is. (Note the naming proximity to
`app_organization`; `app_org` = "us", `app_organization` = an external party.)

### `app_organization` — expanded to the legal entity

```
app_organization
  id                  uuid PK
  org_id              uuid NOT NULL → app_org(id)         -- tenant scope
  legal_name          varchar(255) NOT NULL                -- was `name`
  trade_name          varchar(255)
  gstin               varchar(16)
  pan                 varchar(16)
  billing_address     jsonb NOT NULL                       -- {line1,line2,city,state,stateCode,pincode,country}
  shipping_address    jsonb                                -- null = same as billing
  place_of_supply_state_code  varchar(4)                   -- derived from gstin/billing on write
  is_customer         boolean NOT NULL DEFAULT false
  is_supplier         boolean NOT NULL DEFAULT false
  -- customer terms (used when is_customer)
  credit_limit        decimal(14,2) NOT NULL DEFAULT '0'
  payment_terms_days  integer NOT NULL DEFAULT 30
  -- supplier terms (used when is_supplier)
  msme                boolean NOT NULL DEFAULT false
  udyam_registration  varchar(32)
  default_tds_section app_tds_section NOT NULL DEFAULT 'none'
  supplier_payment_terms_days integer NOT NULL DEFAULT 45
  bank_account_name   varchar(255)
  bank_account_number varchar(32)
  bank_ifsc           varchar(16)
  notes               text
  is_active           boolean NOT NULL DEFAULT true
  erp_external_id     varchar(64)
  created_by          text → user(id)
  created_at / updated_at  timestamp
```

Removed from the old `app_organization`: `name` (→ `legal_name`), `is_default`.
The "Default Standalone Organization" concept is removed — every organization is now
a real party.

### `app_contact` — new

```
app_contact
  id              uuid PK
  org_id          uuid NOT NULL → app_org(id)             -- tenant scope
  organization_id uuid NOT NULL → app_organization(id) ON DELETE CASCADE
  name            varchar(255) NOT NULL
  email           varchar(255)
  phone           varchar(32)
  designation     varchar(128)
  is_primary      boolean NOT NULL DEFAULT false
  is_active       boolean NOT NULL DEFAULT true
  created_by      text → user(id)
  created_at / updated_at  timestamp
```

Lookup support: index on `(org_id, email)` for the portal email lookup.

### Dropped tables

`app_customer` and `app_supplier` are dropped. Their legal fields move to
`app_organization`; their human-contact fields (`primaryEmail`, `phone`) become the
organization's primary `app_contact`.

### Document tables — repointed to the organization

| Table | Change |
|-------|--------|
| `app_sales_doc` | `customer_id` → `organization_id` (FK → `app_organization`); add `contact_id` uuid **NOT NULL** → `app_contact`. `customer_snapshot` keeps its column name; content now freezes org legal data **plus** the addressed contact. |
| `app_customer_payment` | `customer_id` → `organization_id`. |
| `app_purchase_order` | `supplier_id` → `organization_id`; add `contact_id` uuid NULL → `app_contact`. `supplier_snapshot` unchanged in spirit. |
| `app_vendor_bill` | `supplier_id` → `organization_id`; add `contact_id` uuid NULL. |
| `app_payment` | `supplier_id` → `organization_id`. |

`customer_snapshot` / `supplier_snapshot` jsonb columns retain their names to limit
churn; their shape gains a `contact` sub-object `{ id, name, email, phone, designation }`
plus a `primaryContact` sub-object (notification recipient).

**Also drop `app_sales_doc.pdf_blob_url`** and the portal's PDF "Download" column: the
PDF rendering service (`apps/pdf-svc`) was removed as unused, and this column was never
written. Done here because the schema and portal are already being rewritten.

### Enums

`app_erp_entity_kind` gains `'organization'` and `'contact'` (keeps `customer`,
`supplier`, `item` for back-compat of the enum, but new writes use the new values).

---

## Server layer

### Organizations (`server/actions/organizations.ts`, `server/queries/organizations.ts`)

- `createOrganization` / `updateOrganization`: full legal entity. Validate GSTIN/PAN,
  require `billingAddress`, derive `placeOfSupplyStateCode` from GSTIN state code (else
  billing state code) — the derivation helper currently in `customers.ts` moves here.
  Accept role flags and the relevant term group. Enqueue ERP sync (`organization`).
- `listOrganizations(orgId, { role?: 'customer' | 'supplier', search, includeInactive })`
  — replaces the old customer/vendor counts with role-filtered listing.
- `getOrganization(id, orgId)` and `getOrganizationContacts(id, orgId)`.
- Remove `DEFAULT_ORGANIZATION_ID` and the default-org logic.

### Contacts (`server/actions/contacts.ts`, `server/queries/contacts.ts`) — new

- `createContact` / `updateContact` / `deactivateContact`, scoped to an org +
  `organizationId`. Enforce at most reasonable primary handling (setting a new primary
  clears the previous primary within the org).
- `listContacts(organizationId, orgId)`, `getContactByEmail(email, orgId)` for the portal.

### Customers schema/actions

`server/actions/customers.ts` + `customers.schema.ts` are replaced by the
organizations + contacts actions/schemas. The `derivePlaceOfSupply` helper relocates to
organizations.

### Sales documents (`server/actions/sales-docs.ts`, `server/schemas/sales-doc.ts`)

- `salesDocInputSchema`: replace `customerId` with `organizationId` (uuid) and add
  `contactId` (uuid, **required**).
- create/update/convert/cancel: load the organization (not customer); load the contact
  and verify it belongs to the organization; derive POS from the org's
  `placeOfSupplyStateCode`; build `customerSnapshot` from org legal data + contact.
- Conversion/cancel paths copy `organizationId` + `contactId` from the parent doc.
- **Notifications go only to the organization's primary contact** (`is_primary = true`),
  not the document's addressed contact. The snapshot freezes both: `contact` (addressed)
  and `primaryContact` (notification recipient — name/email/phone). Notification helpers
  read `primaryContact`. The same rule applies to vendor-side notifications (PO/bill):
  mail goes to the vendor org's primary contact.

### Payments / PO / vendor bills

Repoint reads/writes from `supplierId`/`customerId` to `organizationId`; PO and vendor
bill resolve an optional `contactId`. Snapshots built from the organization.

### Customer portal (`portal/customer/page.tsx`, `actions.ts`)

- Resolve the logged-in client by **contact email**: `getContactByEmail(email)` →
  `organizationId`.
- List sales docs and payments by `organizationId` (the company's documents).
- `acceptQuotation` / `rejectQuotation`: verify the doc's `organizationId` matches the
  contact's organization.

---

## UI

### Navigation

`Sidebar` / `SidebarNavLinks`: replace "Customers" and "Vendors" with a single
**"Organizations"** entry.

### Organizations section (`app/(app)/organizations/...`)

- **List** (`/organizations`): table of organizations with a role filter
  (All / Customers / Vendors), search, active toggle. Columns: legal name, GSTIN,
  role badges, #contacts.
- **New / Edit form**: legal/tax/address fields, `isCustomer` / `isSupplier`
  checkboxes that reveal the matching term group (credit limit + payment terms for
  customer; MSME/UDYAM/TDS/bank for supplier). Built from the existing `CustomerForm`
  patterns (address sub-form, GSTIN validation), renamed/relocated to an
  `OrganizationForm`.
- **Detail** (`/organizations/[id]`): legal summary + a **Contacts** panel
  (list, add, edit, deactivate; mark primary) + related documents.

The existing `app/(app)/customers/*` and `app/(app)/vendors/*` routes are removed (or
redirect to `/organizations?role=...`).

### Sales document form (`components/sales/SalesDocForm.tsx`)

- "Customer" picker → **Organization** picker (lists `isCustomer` orgs).
- Add a **Contact** picker, required, populated from the selected organization's
  contacts. If the org has no contacts, the form prompts to add one first.
- Place-of-supply label derives from the selected organization.

---

## Seed (`db/seed.ts`)

Replace `seedDemoCustomer` with `seedDemoOrganization`:

- Insert one customer organization (`isCustomer = true`) with billing address and
  `placeOfSupplyStateCode = '36'`.
- Insert one contact `Ansh Kumar` with `email = anshkumar6400@gmail.com`,
  `isPrimary = true`, under that organization — so the existing `client` portal login
  resolves.

## Migration (`db/migrations/0004_organizations.sql`)

Rewrite (pre-launch, destructive is fine):

1. Drop `app_customer`, `app_supplier` (and their dependent FKs) — handle by recreating
   document FK columns.
2. Reshape `app_organization`: rename `name`→`legal_name`, drop `is_default`, add the
   new columns.
3. Create `app_contact` (+ index on `org_id, email`).
4. On document tables, drop old `customer_id`/`supplier_id` and add `organization_id`
   (+ `contact_id` where specified) with FKs.
5. Extend `app_erp_entity_kind` enum with `organization`, `contact`.

(If a base table already exists from prior partial work, the migration drops and
recreates to land on the target shape cleanly. Drizzle schema is the source of truth;
`pnpm db:push`/generate is acceptable since pre-launch.)

## Tests

- Update `tests/unit/sales/sales-doc-schema.test.ts` for `organizationId` + required
  `contactId`.
- Update `e2e/sales-flow.spec.ts` to create an organization + contact, then a sales doc.
- Add a unit test for `derivePlaceOfSupply` in its new organizations home.

## Build order (for the implementation plan)

1. Schema (`db/schema.ts`) + migration 0004.
2. Organizations actions/queries; contacts actions/queries; remove customers schema/actions.
3. Sales-docs + sales-doc schema repoint (organizationId + required contactId).
4. Payments / PO / vendor bills repoint.
5. Customer portal repoint.
6. UI: nav, Organizations list/new/edit/detail + Contacts panel, SalesDocForm pickers;
   remove/redirect old customers & vendors routes.
7. Seed rewrite.
8. Tests.

## Success criteria

- An organization can be created as customer and/or vendor with full legal/tax data.
- Contacts can be added under an organization; one can be primary.
- A sales document requires an organization **and** a contact; its snapshot freezes both.
- The customer portal resolves a logged-in client by contact email to their org's docs.
- Seed produces a working demo org + contact; `pnpm build`, unit tests, and the sales
  e2e pass.
