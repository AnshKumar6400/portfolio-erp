# Organization / Customer / Contact Model Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `app_organization` the external legal/billable entity (GSTIN, PAN, addresses, place of supply, customer + vendor terms) and introduce `app_contact` for the people inside it; repoint all documents to bill the organization and require a contact on sales documents.

**Architecture:** Flat organization table with `isCustomer`/`isSupplier` role flags and both term groups. Contacts (`app_contact`) belong to an organization; one is `isPrimary` and is the sole notification recipient. Sales docs / payments / POs / vendor bills reference `organizationId`; sales docs additionally require `contactId`. Pre-launch, so tables are reshaped cleanly and the seed rebuilt — no data migration.

**Tech Stack:** Next.js 15 App Router, Drizzle ORM (Postgres), Zod, react-hook-form, NextAuth, Vitest, Playwright, Biome.

**Spec:** `docs/superpowers/specs/2026-06-02-organization-customer-contact-model-design.md`

**Conventions for every commit:** run `pnpm --filter @rapidcircuitry/web typecheck` (from repo root) or `pnpm typecheck` (from `apps/web`) before committing; keep commits scoped to the task.

---

## File Structure

**Schema / migrations**
- `apps/web/src/db/schema.ts` — expand `appOrganization`, add `appContact`, drop `appCustomer`/`appSupplier`, repoint document FKs, drop `pdfBlobUrl`, extend `erpEntityKind`.
- `apps/web/src/db/migrations/0004_organizations.sql` — rewritten (or regenerated) to the new shape.

**Server — schemas (pure, no server-only)**
- `apps/web/src/server/schemas/organization.ts` — NEW. Zod for organization input + address.
- `apps/web/src/server/schemas/contact.ts` — NEW. Zod for contact input.
- `apps/web/src/server/schemas/sales-doc.ts` — MODIFY. `customerId`→`organizationId`, add required `contactId`.

**Server — actions / queries**
- `apps/web/src/server/actions/organizations.ts` — MODIFY (expand to full legal entity + place-of-supply derivation + ERP sync).
- `apps/web/src/server/queries/organizations.ts` — MODIFY (role-filtered list; drop default-org logic).
- `apps/web/src/server/actions/contacts.ts` — NEW.
- `apps/web/src/server/queries/contacts.ts` — NEW.
- `apps/web/src/server/actions/sales-docs.ts` — MODIFY (org + required contact + primaryContact snapshot).
- `apps/web/src/server/actions/customers.ts` + `customers.schema.ts` — DELETE.
- `apps/web/src/server/queries/customers.ts` — DELETE.
- Vendor-side: `apps/web/src/server/actions/purchase-orders.ts`, `vendor-bills.ts` (if present), `payments.ts` (if present) — MODIFY (`supplierId`→`organizationId`, + `contactId` on PO/bill).

**UI**
- `apps/web/src/components/layout/SidebarNavLinks.tsx` — MODIFY (Customers+Vendors → Organizations).
- `apps/web/src/app/(app)/organizations/` — NEW (list, new, [id] detail with Contacts panel).
- `apps/web/src/components/masters/OrganizationForm.tsx` — NEW (from CustomerForm).
- `apps/web/src/components/masters/ContactForm.tsx` — NEW.
- `apps/web/src/components/sales/SalesDocForm.tsx` — MODIFY (Organization picker + required Contact picker).
- `apps/web/src/app/(app)/customers/`, `apps/web/src/app/(app)/vendors/` — DELETE (replaced by redirects to `/organizations`).
- `apps/web/src/app/(app)/portal/customer/page.tsx` + `actions.ts` — MODIFY (resolve by contact email → organizationId).

**Seed / tests**
- `apps/web/src/db/seed.ts` — MODIFY (`seedDemoOrganization` + primary contact).
- `apps/web/tests/unit/sales/sales-doc-schema.test.ts` — MODIFY.
- `apps/web/tests/unit/organizations/place-of-supply.test.ts` — NEW.
- `apps/web/e2e/sales-flow.spec.ts` — MODIFY.

---

## Phase 1 — Schema

### Task 1: Expand `appOrganization` and add `appContact`

**Files:**
- Modify: `apps/web/src/db/schema.ts`

- [ ] **Step 1: Replace the `appOrganization` table definition**

Find the current `appOrganization` definition (the "customer-side grouping" block) and replace it entirely with:

```ts
/**
 * Organization — the external legal/billable entity (customer and/or supplier).
 * Holds tax identity, addresses, place of supply, role flags, and the
 * customer-specific and supplier-specific term groups. A company that is both a
 * customer and a supplier is a single row with both flags set.
 */
export const appOrganization = pgTable('app_organization', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  legalName: varchar('legal_name', { length: 255 }).notNull(),
  tradeName: varchar('trade_name', { length: 255 }),
  gstin: varchar('gstin', { length: 16 }),
  pan: varchar('pan', { length: 16 }),
  billingAddress: jsonb('billing_address').notNull(),
  shippingAddress: jsonb('shipping_address'),
  placeOfSupplyStateCode: varchar('place_of_supply_state_code', { length: 4 }),
  isCustomer: boolean('is_customer').notNull().default(false),
  isSupplier: boolean('is_supplier').notNull().default(false),
  // customer terms
  creditLimit: decimal('credit_limit', { precision: 14, scale: 2 }).notNull().default('0'),
  paymentTermsDays: integer('payment_terms_days').notNull().default(30),
  // supplier terms
  msme: boolean('msme').notNull().default(false),
  udyamRegistration: varchar('udyam_registration', { length: 32 }),
  defaultTdsSection: tdsSection('default_tds_section').notNull().default('none'),
  supplierPaymentTermsDays: integer('supplier_payment_terms_days').notNull().default(45),
  bankAccountName: varchar('bank_account_name', { length: 255 }),
  bankAccountNumber: varchar('bank_account_number', { length: 32 }),
  bankIfsc: varchar('bank_ifsc', { length: 16 }),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  erpExternalId: varchar('erp_external_id', { length: 64 }),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

/**
 * Contact — a person inside an organization. Notifications go to the org's
 * primary contact (isPrimary = true). The portal resolves a logged-in client
 * by matching session email to a contact's email.
 */
export const appContact = pgTable('app_contact', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => appOrg.id),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => appOrganization.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }),
  phone: varchar('phone', { length: 32 }),
  designation: varchar('designation', { length: 128 }),
  isPrimary: boolean('is_primary').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});
```

- [ ] **Step 2: Delete the `appCustomer` and `appSupplier` table definitions**

Remove both `export const appCustomer = pgTable('app_customer', {...})` and
`export const appSupplier = pgTable('app_supplier', {...})` blocks entirely.

- [ ] **Step 3: Run typecheck to see the breakage surface**

Run (from `apps/web`): `pnpm typecheck`
Expected: FAIL — many `Cannot find name 'appCustomer'` / `'appSupplier'` errors across actions, queries, seed, portal. This is the to-do list for Phases 2–6. Do not fix yet.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/db/schema.ts
git commit -m "feat(schema): expand app_organization to legal entity, add app_contact"
```

### Task 2: Repoint document tables and extend the ERP enum

**Files:**
- Modify: `apps/web/src/db/schema.ts`

- [ ] **Step 1: Extend the ERP entity-kind enum**

Find `export const erpEntityKind = pgEnum('app_erp_entity_kind', ['customer', 'supplier', 'item']);` and replace with:

```ts
export const erpEntityKind = pgEnum('app_erp_entity_kind', [
  'customer',
  'supplier',
  'item',
  'organization',
  'contact',
]);
```

- [ ] **Step 2: Repoint `appSalesDoc`**

In the `appSalesDoc` definition: replace the `customerId` column and add `contactId`; remove `pdfBlobUrl`. Replace:

```ts
  customerId: uuid('customer_id')
    .notNull()
    .references(() => appCustomer.id),
  customerSnapshot: jsonb('customer_snapshot').notNull(),
```
with:
```ts
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => appOrganization.id),
  contactId: uuid('contact_id')
    .notNull()
    .references(() => appContact.id),
  customerSnapshot: jsonb('customer_snapshot').notNull(),
```
and delete the line `pdfBlobUrl: text('pdf_blob_url'),`.

- [ ] **Step 3: Repoint `appCustomerPayment`**

Replace:
```ts
  customerId: uuid('customer_id').notNull().references(() => appCustomer.id),
```
with:
```ts
  organizationId: uuid('organization_id').notNull().references(() => appOrganization.id),
```

- [ ] **Step 4: Repoint `appPurchaseOrder` and `appVendorBill`**

In `appPurchaseOrder` replace:
```ts
  supplierId: uuid('supplier_id')
    .notNull()
    .references(() => appSupplier.id),
```
with:
```ts
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => appOrganization.id),
  contactId: uuid('contact_id').references(() => appContact.id),
```
Apply the identical replacement in `appVendorBill`.

- [ ] **Step 5: Repoint `appPayment`**

Replace:
```ts
  supplierId: uuid('supplier_id').references(() => appSupplier.id),
```
with:
```ts
  organizationId: uuid('organization_id').references(() => appOrganization.id),
```

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/db/schema.ts
git commit -m "feat(schema): bill documents to organization; require contact on sales docs"
```

### Task 3: Regenerate migration 0004 and apply to dev DB

**Files:**
- Delete + regenerate: `apps/web/src/db/migrations/0004_organizations.sql` (+ Drizzle meta)

- [ ] **Step 1: Remove the stale partial migration**

The untracked `0004_organizations.sql` reflects the old folder-shaped org. Delete it so Drizzle regenerates from the new schema:

```bash
rm apps/web/src/db/migrations/0004_organizations.sql
```
Also remove its entry from `apps/web/src/db/migrations/meta/_journal.json` if one was added for 0004, and delete `apps/web/src/db/migrations/meta/0004_snapshot.json` if present.

- [ ] **Step 2: Generate a fresh migration from schema.ts**

Run (from `apps/web`): `pnpm db:generate`
Expected: a new `0004_*.sql` is created containing: alter `app_organization` (rename `name`→`legal_name`, drop `is_default`, add new columns), create `app_contact`, drop `app_customer`/`app_supplier`, alter document FK columns, add enum values.

- [ ] **Step 3: Inspect the generated SQL**

Open the generated `0004_*.sql`. Confirm it drops `app_customer`/`app_supplier`, creates `app_contact`, and adds `organization_id`/`contact_id` to the document tables. If Drizzle emitted destructive statements behind a guard, that is expected (pre-launch).

- [ ] **Step 4: Apply to the dev database**

Run (from `apps/web`, with env loaded as `db:seed` does): `pnpm db:push`
Expected: schema applied; no error. (Use `db:push` rather than `db:migrate` to avoid prior-migration drift on the dev DB.)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/db/migrations
git commit -m "chore(db): regenerate migration 0004 for organization/contact model"
```

---

## Phase 2 — Server schemas (pure Zod) with TDD

### Task 4: Organization input schema + place-of-supply helper

**Files:**
- Create: `apps/web/src/server/schemas/organization.ts`
- Test: `apps/web/tests/unit/organizations/place-of-supply.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/tests/unit/organizations/place-of-supply.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { derivePlaceOfSupply, organizationInputSchema } from '@/server/schemas/organization';

describe('derivePlaceOfSupply', () => {
  it('uses the GSTIN state code when GSTIN is valid', () => {
    // 36 = Telangana; a valid Telangana GSTIN
    expect(derivePlaceOfSupply('36AABCC1234D1Z5', '07')).toBe('36');
  });
  it('falls back to billing state code when GSTIN is absent', () => {
    expect(derivePlaceOfSupply(undefined, '07')).toBe('07');
  });
});

describe('organizationInputSchema', () => {
  it('requires a legal name and billing address', () => {
    const r = organizationInputSchema.safeParse({});
    expect(r.success).toBe(false);
  });
  it('accepts a minimal customer organization', () => {
    const r = organizationInputSchema.safeParse({
      legalName: 'Acme Pvt Ltd',
      isCustomer: true,
      billingAddress: { line1: 'A', city: 'Hyderabad', stateCode: '36', pincode: '500001', country: 'India' },
    });
    expect(r.success).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run (from `apps/web`): `pnpm test -- place-of-supply`
Expected: FAIL — cannot resolve `@/server/schemas/organization`.

- [ ] **Step 3: Implement the schema + helper**

Create `apps/web/src/server/schemas/organization.ts`:

```ts
import { validateGstin } from '@rapidcircuitry/gst';
import { z } from 'zod';

export const addressSchema = z.object({
  line1: z.string().min(1, 'Address line 1 is required'),
  line2: z.string().optional(),
  city: z.string().min(1, 'City is required'),
  stateCode: z.string().regex(/^\d{2}$/, 'State code must be 2 digits'),
  pincode: z.string().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
  country: z.string().default('India'),
});

/** State code from a valid GSTIN, else the billing state code. */
export function derivePlaceOfSupply(
  gstin: string | undefined,
  billingStateCode: string,
): string {
  if (gstin) {
    const r = validateGstin(gstin);
    if (r.valid) return r.parts.stateCode;
  }
  return billingStateCode;
}

const gstinField = z
  .string()
  .optional()
  .refine((v) => !v || validateGstin(v).valid, 'Invalid GSTIN');

const panField = z
  .string()
  .optional()
  .transform((v) => (v === '' ? undefined : v))
  .pipe(z.string().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Invalid PAN format').optional());

export const organizationInputSchema = z.object({
  legalName: z.string().min(1, 'Legal name is required').max(255),
  tradeName: z.string().max(255).optional(),
  gstin: gstinField,
  pan: panField,
  billingAddress: addressSchema,
  shippingAddress: addressSchema.partial().extend({ sameAsBilling: z.boolean().default(true) }).optional(),
  isCustomer: z.boolean().default(false),
  isSupplier: z.boolean().default(false),
  // customer terms
  creditLimit: z.number().min(0).default(0),
  paymentTermsDays: z.number().int().min(0).max(365).default(30),
  // supplier terms
  msme: z.boolean().default(false),
  udyamRegistration: z.string().max(32).optional(),
  defaultTdsSection: z.enum(['194C', '194J', '194Q', '194I', '194H', '194O', 'none']).default('none'),
  supplierPaymentTermsDays: z.number().int().min(0).max(365).default(45),
  bankAccountName: z.string().max(255).optional(),
  bankAccountNumber: z.string().max(32).optional(),
  bankIfsc: z.string().max(16).optional(),
  notes: z.string().max(2000).optional(),
});

export type OrganizationInput = z.infer<typeof organizationInputSchema>;
```

- [ ] **Step 4: Run the test to verify it passes**

Run (from `apps/web`): `pnpm test -- place-of-supply`
Expected: PASS (4 assertions).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/schemas/organization.ts apps/web/tests/unit/organizations/place-of-supply.test.ts
git commit -m "feat(schema): organization input schema + place-of-supply helper"
```

### Task 5: Contact input schema

**Files:**
- Create: `apps/web/src/server/schemas/contact.ts`
- Test: `apps/web/tests/unit/contacts/contact-schema.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/tests/unit/contacts/contact-schema.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { contactInputSchema } from '@/server/schemas/contact';

describe('contactInputSchema', () => {
  it('requires a name', () => {
    expect(contactInputSchema.safeParse({ email: 'a@b.com' }).success).toBe(false);
  });
  it('accepts a valid contact and coerces empty email to undefined', () => {
    const r = contactInputSchema.safeParse({ name: 'Ravi', email: '', phone: '+91-99', isPrimary: true });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.email).toBeUndefined();
  });
  it('rejects an invalid email', () => {
    expect(contactInputSchema.safeParse({ name: 'Ravi', email: 'nope' }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run (from `apps/web`): `pnpm test -- contact-schema`
Expected: FAIL — cannot resolve `@/server/schemas/contact`.

- [ ] **Step 3: Implement the schema**

Create `apps/web/src/server/schemas/contact.ts`:

```ts
import { z } from 'zod';

export const contactInputSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  email: z
    .string()
    .optional()
    .transform((v) => (v === '' ? undefined : v))
    .pipe(z.string().email('Invalid email address').optional()),
  phone: z.string().max(32).optional(),
  designation: z.string().max(128).optional(),
  isPrimary: z.boolean().default(false),
});

export type ContactInput = z.infer<typeof contactInputSchema>;
```

- [ ] **Step 4: Run the test to verify it passes**

Run (from `apps/web`): `pnpm test -- contact-schema`
Expected: PASS (3 assertions).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/schemas/contact.ts apps/web/tests/unit/contacts/contact-schema.test.ts
git commit -m "feat(schema): contact input schema"
```

---

## Phase 3 — Organizations & Contacts server layer

### Task 6: Organizations queries

**Files:**
- Modify: `apps/web/src/server/queries/organizations.ts`

- [ ] **Step 1: Replace the file contents**

Replace the entire file with (drops `DEFAULT_ORGANIZATION_ID` and the customer/vendor master joins; lists by role flag):

```ts
import 'server-only';
import { appContact, appOrganization } from '@/db/schema';
import { db } from '@/lib/db';
import { and, desc, eq, ilike, sql } from 'drizzle-orm';

export type OrganizationRow = typeof appOrganization.$inferSelect;

export interface ListOrganizationsOptions {
  orgId: string;
  role?: 'customer' | 'supplier';
  search?: string;
  includeInactive?: boolean;
}

export async function listOrganizations(opts: ListOrganizationsOptions) {
  const { orgId, role, search, includeInactive = false } = opts;
  const conditions = [eq(appOrganization.orgId, orgId)];
  if (!includeInactive) conditions.push(eq(appOrganization.isActive, true));
  if (role === 'customer') conditions.push(eq(appOrganization.isCustomer, true));
  if (role === 'supplier') conditions.push(eq(appOrganization.isSupplier, true));
  if (search && search.trim()) conditions.push(ilike(appOrganization.legalName, `%${search.trim()}%`));

  const orgs = await db
    .select()
    .from(appOrganization)
    .where(and(...conditions))
    .orderBy(desc(appOrganization.createdAt));

  const counts = await db
    .select({ organizationId: appContact.organizationId, c: sql<number>`count(*)::int` })
    .from(appContact)
    .where(eq(appContact.orgId, orgId))
    .groupBy(appContact.organizationId);
  const countMap = new Map(counts.map((r) => [r.organizationId, Number(r.c)]));

  return orgs.map((o) => ({ ...o, contactCount: countMap.get(o.id) ?? 0 }));
}

export async function getOrganization(id: string, orgId: string): Promise<OrganizationRow | null> {
  const [org] = await db
    .select()
    .from(appOrganization)
    .where(and(eq(appOrganization.id, id), eq(appOrganization.orgId, orgId)))
    .limit(1);
  return org ?? null;
}
```

- [ ] **Step 2: Typecheck**

Run (from `apps/web`): `pnpm typecheck` — this file should have no errors (other files still will).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/server/queries/organizations.ts
git commit -m "feat(queries): role-filtered organization listing"
```

### Task 7: Contacts queries + actions

**Files:**
- Create: `apps/web/src/server/queries/contacts.ts`
- Create: `apps/web/src/server/actions/contacts.ts`

- [ ] **Step 1: Create the queries**

Create `apps/web/src/server/queries/contacts.ts`:

```ts
import 'server-only';
import { appContact } from '@/db/schema';
import { db } from '@/lib/db';
import { and, desc, eq } from 'drizzle-orm';

export type ContactRow = typeof appContact.$inferSelect;

export async function listContacts(organizationId: string, orgId: string): Promise<ContactRow[]> {
  return db
    .select()
    .from(appContact)
    .where(and(eq(appContact.organizationId, organizationId), eq(appContact.orgId, orgId)))
    .orderBy(desc(appContact.isPrimary), desc(appContact.createdAt));
}

export async function getPrimaryContact(organizationId: string, orgId: string): Promise<ContactRow | null> {
  const [c] = await db
    .select()
    .from(appContact)
    .where(and(eq(appContact.organizationId, organizationId), eq(appContact.orgId, orgId), eq(appContact.isPrimary, true)))
    .limit(1);
  return c ?? null;
}

export async function getContactByEmail(email: string, orgId: string): Promise<ContactRow | null> {
  const [c] = await db
    .select()
    .from(appContact)
    .where(and(eq(appContact.email, email), eq(appContact.orgId, orgId), eq(appContact.isActive, true)))
    .limit(1);
  return c ?? null;
}
```

- [ ] **Step 2: Create the actions**

Create `apps/web/src/server/actions/contacts.ts`:

```ts
'use server';

import 'server-only';
import { appContact } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { type ContactInput, contactInputSchema } from '@/server/schemas/contact';
import { and, eq, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

const ROLES = ['ceo', 'accountant', 'sales'] as const;

export type ContactActionResult = { ok: true; id: string } | { ok: false; error: string };

export async function createContact(
  organizationId: string,
  input: ContactInput,
): Promise<ContactActionResult> {
  let session;
  try {
    session = await requireRole(ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned' };

  const parsed = contactInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.errors[0]?.message ?? 'Invalid input' };
  const data = parsed.data;

  try {
    const [row] = await db
      .insert(appContact)
      .values({
        orgId,
        organizationId,
        name: data.name,
        email: data.email ?? null,
        phone: data.phone ?? null,
        designation: data.designation ?? null,
        isPrimary: data.isPrimary,
        createdBy: session.user.id,
      })
      .returning({ id: appContact.id });

    if (data.isPrimary && row) await demoteOtherPrimaries(organizationId, orgId, row.id);
    revalidatePath(`/organizations/${organizationId}`);
    return { ok: true, id: row!.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to create contact' };
  }
}

export async function updateContact(
  id: string,
  organizationId: string,
  input: ContactInput,
): Promise<ContactActionResult> {
  let session;
  try {
    session = await requireRole(ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned' };

  const parsed = contactInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.errors[0]?.message ?? 'Invalid input' };
  const data = parsed.data;

  try {
    await db
      .update(appContact)
      .set({
        name: data.name,
        email: data.email ?? null,
        phone: data.phone ?? null,
        designation: data.designation ?? null,
        isPrimary: data.isPrimary,
        updatedAt: new Date(),
      })
      .where(and(eq(appContact.id, id), eq(appContact.orgId, orgId)));

    if (data.isPrimary) await demoteOtherPrimaries(organizationId, orgId, id);
    revalidatePath(`/organizations/${organizationId}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update contact' };
  }
}

export async function deactivateContact(id: string, organizationId: string): Promise<ContactActionResult> {
  let session;
  try {
    session = await requireRole(['ceo', 'accountant']);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned' };
  try {
    await db
      .update(appContact)
      .set({ isActive: false, isPrimary: false, updatedAt: new Date() })
      .where(and(eq(appContact.id, id), eq(appContact.orgId, orgId)));
    revalidatePath(`/organizations/${organizationId}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to deactivate' };
  }
}

/** Ensure exactly one primary contact per organization. */
async function demoteOtherPrimaries(organizationId: string, orgId: string, keepId: string) {
  await db
    .update(appContact)
    .set({ isPrimary: false })
    .where(
      and(
        eq(appContact.organizationId, organizationId),
        eq(appContact.orgId, orgId),
        ne(appContact.id, keepId),
      ),
    );
}
```

- [ ] **Step 3: Typecheck**

Run (from `apps/web`): `pnpm typecheck` — these two files should be clean.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/server/queries/contacts.ts apps/web/src/server/actions/contacts.ts
git commit -m "feat: contacts queries + CRUD actions with single-primary invariant"
```

### Task 8: Organizations actions (full legal entity)

**Files:**
- Modify: `apps/web/src/server/actions/organizations.ts`

- [ ] **Step 1: Replace the file contents**

Replace the entire file with:

```ts
'use server';

import 'server-only';
import { appOrganization } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { enqueueErpSync } from '@/server/erp-sync';
import { type OrganizationInput, derivePlaceOfSupply, organizationInputSchema } from '@/server/schemas/organization';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

const ROLES = ['ceo', 'accountant', 'sales'] as const;

export type OrgActionResult = { ok: true; id: string } | { ok: false; error: string };

function toRow(data: OrganizationInput, placeOfSupply: string) {
  const shipping =
    data.shippingAddress && !data.shippingAddress.sameAsBilling ? data.shippingAddress : null;
  return {
    legalName: data.legalName,
    tradeName: data.tradeName ?? null,
    gstin: data.gstin && data.gstin !== '' ? data.gstin : null,
    pan: data.pan ?? null,
    billingAddress: data.billingAddress,
    shippingAddress: shipping ?? undefined,
    placeOfSupplyStateCode: placeOfSupply,
    isCustomer: data.isCustomer,
    isSupplier: data.isSupplier,
    creditLimit: String(data.creditLimit),
    paymentTermsDays: data.paymentTermsDays,
    msme: data.msme,
    udyamRegistration: data.udyamRegistration ?? null,
    defaultTdsSection: data.defaultTdsSection,
    supplierPaymentTermsDays: data.supplierPaymentTermsDays,
    bankAccountName: data.bankAccountName ?? null,
    bankAccountNumber: data.bankAccountNumber ?? null,
    bankIfsc: data.bankIfsc ?? null,
    notes: data.notes ?? null,
  };
}

export async function createOrganization(input: OrganizationInput): Promise<OrgActionResult> {
  let session;
  try {
    session = await requireRole(ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = organizationInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.errors[0]?.message ?? 'Invalid input' };
  const data = parsed.data;
  const pos = derivePlaceOfSupply(data.gstin, data.billingAddress.stateCode);

  try {
    const [row] = await db
      .insert(appOrganization)
      .values({ orgId, createdBy: session.user.id, ...toRow(data, pos) })
      .returning({ id: appOrganization.id });

    await enqueueErpSync({
      entityKind: 'organization',
      entityId: row!.id,
      payload: { legal_name: data.legalName, gstin: data.gstin ?? null, pan: data.pan ?? null },
      actorUserId: session.user.id,
    });

    revalidatePath('/organizations');
    return { ok: true, id: row!.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to create organization' };
  }
}

export async function updateOrganization(id: string, input: OrganizationInput): Promise<OrgActionResult> {
  let session;
  try {
    session = await requireRole(ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned' };

  const parsed = organizationInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.errors[0]?.message ?? 'Invalid input' };
  const data = parsed.data;
  const pos = derivePlaceOfSupply(data.gstin, data.billingAddress.stateCode);

  try {
    await db
      .update(appOrganization)
      .set({ ...toRow(data, pos), updatedAt: new Date() })
      .where(and(eq(appOrganization.id, id), eq(appOrganization.orgId, orgId)));

    revalidatePath('/organizations');
    revalidatePath(`/organizations/${id}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update' };
  }
}

export async function deactivateOrganization(id: string): Promise<OrgActionResult> {
  let session;
  try {
    session = await requireRole(['ceo', 'accountant']);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned' };
  try {
    await db
      .update(appOrganization)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(appOrganization.id, id), eq(appOrganization.orgId, orgId)));
    revalidatePath('/organizations');
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to deactivate' };
  }
}
```

> NOTE: verify `enqueueErpSync`'s signature in `apps/web/src/server/erp-sync.ts` matches `{ entityKind, entityId, payload, actorUserId }`. It does today for `'customer'`; `'organization'` is now a valid enum value (Task 2).

- [ ] **Step 2: Delete the obsolete customers files**

```bash
git rm apps/web/src/server/actions/customers.ts apps/web/src/server/actions/customers.schema.ts apps/web/src/server/queries/customers.ts
```

- [ ] **Step 3: Typecheck**

Run (from `apps/web`): `pnpm typecheck`
Expected: organizations.ts is clean. Remaining errors now only in sales-docs, portal, vendor-side, seed, and UI (next phases).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/server/actions/organizations.ts
git commit -m "feat(actions): organizations as full legal entity; remove customers master files"
```

---

## Phase 4 — Sales documents

### Task 9: Sales-doc schema — organizationId + required contactId

**Files:**
- Modify: `apps/web/src/server/schemas/sales-doc.ts`
- Test: `apps/web/tests/unit/sales/sales-doc-schema.test.ts`

- [ ] **Step 1: Update the schema**

In `salesDocInputSchema`, replace:
```ts
  /** UUID of the customer master row */
  customerId: z.string().uuid('Customer ID must be a valid UUID'),
```
with:
```ts
  /** UUID of the billed organization */
  organizationId: z.string().uuid('Organization ID must be a valid UUID'),
  /** UUID of the contact the document is addressed to (required) */
  contactId: z.string().uuid('A contact is required'),
```

- [ ] **Step 2: Update the test**

Open `apps/web/tests/unit/sales/sales-doc-schema.test.ts`. Replace any `customerId` field in test fixtures with both `organizationId` and `contactId` (use any valid UUID, e.g. `'11111111-1111-4111-8111-111111111111'`). Add a case asserting a payload **without** `contactId` fails:

```ts
it('rejects a sales doc with no contact', () => {
  const r = salesDocInputSchema.safeParse({
    organizationId: '11111111-1111-4111-8111-111111111111',
    type: 'quotation',
    docDate: '2026-05-09',
    lines: [{ description: 'X', hsnSac: '9983', qty: 1, unitRate: 100, gstRate: 18 }],
  });
  expect(r.success).toBe(false);
});
```

- [ ] **Step 3: Run the test**

Run (from `apps/web`): `pnpm test -- sales-doc-schema`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/server/schemas/sales-doc.ts apps/web/tests/unit/sales/sales-doc-schema.test.ts
git commit -m "feat(sales): sales doc requires organizationId + contactId"
```

### Task 10: Sales-doc actions — org lookup, required contact, primary-contact snapshot

**Files:**
- Modify: `apps/web/src/server/actions/sales-docs.ts`

> Read the current file first. The changes below apply to `createSalesDoc` and `updateSalesDoc`, and the snapshot/insert in `convertToProforma`, `convertToTaxInvoice`, `cancelTaxInvoice`.

- [ ] **Step 1: Swap the imports and party lookup**

Replace `import { ..., appCustomer, ... }` with `appOrganization` (and keep the others). Add at top:
```ts
import { appContact, appOrganization } from '@/db/schema';
import { getPrimaryContact } from '@/server/queries/contacts';
```
Remove `appCustomer` from imports.

- [ ] **Step 2: In `createSalesDoc`, replace the customer fetch + snapshot block**

Replace the block that selects `appCustomer` and builds `customerSnapshot` with:
```ts
  const [organization] = await db
    .select()
    .from(appOrganization)
    .where(and(eq(appOrganization.id, data.organizationId), eq(appOrganization.orgId, orgId)))
    .limit(1);
  if (!organization) return { ok: false, error: 'Organization not found' };

  const [contact] = await db
    .select()
    .from(appContact)
    .where(and(eq(appContact.id, data.contactId), eq(appContact.organizationId, organization.id)))
    .limit(1);
  if (!contact) return { ok: false, error: 'Contact not found for this organization' };

  const primaryContact = (await getPrimaryContact(organization.id, orgId)) ?? contact;

  const posKind = derivePosKind(organization.placeOfSupplyStateCode);
  const placeOfSupplyStateCode = organization.placeOfSupplyStateCode ?? ORG_STATE_CODE;

  const customerSnapshot = {
    id: organization.id,
    legalName: organization.legalName,
    tradeName: organization.tradeName,
    gstin: organization.gstin,
    pan: organization.pan,
    billingAddress: organization.billingAddress,
    shippingAddress: organization.shippingAddress,
    placeOfSupplyStateCode: organization.placeOfSupplyStateCode,
    contact: { id: contact.id, name: contact.name, email: contact.email, phone: contact.phone, designation: contact.designation },
    primaryContact: { name: primaryContact.name, email: primaryContact.email, phone: primaryContact.phone },
  };
```

- [ ] **Step 3: Update the `appSalesDoc` insert values**

In the `.insert(appSalesDoc).values({...})` call, replace `customerId: data.customerId,` with:
```ts
          organizationId: data.organizationId,
          contactId: data.contactId,
```

- [ ] **Step 4: Update the notification recipient**

In the `notifyCustomerDocCreated` call's `customer` object, source name/email/phone from the primary contact:
```ts
          customer: {
            legalName: organization.legalName,
            tradeName: organization.tradeName,
            primaryEmail: primaryContact.email,
            phone: primaryContact.phone,
          },
```
And replace the prior `customer.legalName` reference in the `enqueueErpSyncBestEffort` payload with `organization.legalName`.

- [ ] **Step 5: Apply the same lookup/snapshot/insert changes to `updateSalesDoc`**

Mirror Steps 2–3 in `updateSalesDoc`: fetch `appOrganization`+`appContact`, build the same `customerSnapshot`, and set `organizationId: data.organizationId, contactId: data.contactId` in the `.update(...).set({...})` call (replacing `customerId: data.customerId`).

- [ ] **Step 6: Fix conversion/cancel inserts to copy organizationId + contactId**

In `convertToProforma`, `convertToTaxInvoice`, and `cancelTaxInvoice`, every `.insert(appSalesDoc).values({...})` currently sets `customerId: parent.customerId` (or `doc.customerId`). Replace each with:
```ts
        organizationId: parent.organizationId,
        contactId: parent.contactId,
```
(use `doc.` instead of `parent.` inside `cancelTaxInvoice`). The notification blocks there read `parent.customerSnapshot` — update their `customer: { ... primaryEmail: snap.primaryContact?.email, phone: snap.primaryContact?.phone }` to read from the `primaryContact` sub-object; cast the snapshot type accordingly.

- [ ] **Step 7: Update the `transitionStatus` notification**

Its `select` reads `customerSnapshot`; in the notify block, change `snap.primaryEmail`/`snap.phone` to `snap.primaryContact?.email`/`snap.primaryContact?.phone`. Update the inline snapshot type to `{ legalName?: string; tradeName?: string; primaryContact?: { email?: string; phone?: string } }`.

- [ ] **Step 8: Typecheck**

Run (from `apps/web`): `pnpm typecheck` — sales-docs.ts should now be clean.

- [ ] **Step 9: Commit**

```bash
git add apps/web/src/server/actions/sales-docs.ts
git commit -m "feat(sales): bill organization, require contact, notify primary contact"
```

---

## Phase 5 — Vendor side & customer portal

### Task 11: Repoint purchase orders, vendor bills, payments

**Files:**
- Modify: `apps/web/src/server/actions/purchase-orders.ts`
- Modify (if present): vendor-bill and payment action/query files (find via `grep -rl "appSupplier\|supplierId" apps/web/src/server`)

> Read each file first. Mechanical repointing — the field names on the new `appOrganization` superset every field the old `appSupplier` exposed (`legalName`, `gstin`, `pan`, `billingAddress`, `defaultTdsSection`, `bankAccount*`, etc.), so snapshot-building code keeps working after the table swap.

- [ ] **Step 1: Find all supplier references**

Run (from repo root): `grep -rn "appSupplier\|supplierId" apps/web/src/server apps/web/src/app`
Note every file and line.

- [ ] **Step 2: Swap table + column in each**

In each file: change `import { ..., appSupplier, ... }` → `appOrganization`; change `.from(appSupplier)` → `.from(appOrganization)`; change `eq(appSupplier.id, X)` → `eq(appOrganization.id, X)`; change writes of `supplierId: X` → `organizationId: X`. Where the code filters suppliers, add `eq(appOrganization.isSupplier, true)`.

- [ ] **Step 3: Add contact to PO/vendor-bill creation (optional contact)**

If the PO/vendor-bill create action accepts a supplier, allow an optional `contactId` and set it on insert (`contactId: input.contactId ?? null`). If the form does not yet pass one, default to the org's primary contact via `getPrimaryContact(organizationId, orgId)` and store its id, else `null`.

- [ ] **Step 4: Typecheck**

Run (from `apps/web`): `pnpm typecheck` — vendor-side files clean.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server
git commit -m "feat(procurement): repoint POs, vendor bills, payments to organization"
```

### Task 12: Customer portal resolves by contact email

**Files:**
- Modify: `apps/web/src/app/(app)/portal/customer/page.tsx`
- Modify: `apps/web/src/app/(app)/portal/customer/actions.ts`

- [ ] **Step 1: page.tsx — resolve contact → organization**

Replace the import `import { appCustomer, ... }` with `import { appContact, appOrganization, appCustomerPayment, appSalesDoc, appSalesDocLine } from '@/db/schema';`.

Replace the `[customer] = await db.select(...).from(appCustomer)...` lookup with:
```ts
  const [contact] = await db
    .select({ organizationId: appContact.organizationId })
    .from(appContact)
    .where(and(eq(appContact.email, email), eq(appContact.orgId, ORG_ID), eq(appContact.isActive, true)))
    .limit(1);

  if (!contact) {
    return (/* keep the existing "No records found" block, unchanged */);
  }

  const [organization] = await db
    .select({ id: appOrganization.id, legalName: appOrganization.legalName, tradeName: appOrganization.tradeName })
    .from(appOrganization)
    .where(and(eq(appOrganization.id, contact.organizationId), eq(appOrganization.orgId, ORG_ID)))
    .limit(1);
  if (!organization) return (/* same "No records found" block */);
```
Then replace every later use of `customer.id` with `organization.id`, `customer.tradeName`/`customer.legalName` with `organization.tradeName`/`organization.legalName`, and the docs query `eq(appSalesDoc.customerId, customer.id)` → `eq(appSalesDoc.organizationId, organization.id)`. In `PaymentsTab`, change the prop to `organizationId={organization.id}` and inside it query `eq(appCustomerPayment.organizationId, organizationId)`.

- [ ] **Step 2: actions.ts — verify by organization**

Replace `getVerifiedCustomer` with a contact→org resolver:
```ts
async function getVerifiedOrg(email: string) {
  const [contact] = await db
    .select({ organizationId: appContact.organizationId })
    .from(appContact)
    .where(and(eq(appContact.email, email), eq(appContact.orgId, ORG_ID), eq(appContact.isActive, true)))
    .limit(1);
  return contact ? { id: contact.organizationId } : null;
}
```
Update imports (`appContact` instead of `appCustomer`). In `getVerifiedDoc`, select `organizationId: appSalesDoc.organizationId` and compare `doc.organizationId !== organizationId`. Update both `acceptQuotation`/`rejectQuotation` to call `getVerifiedOrg` and pass `org.id`.

- [ ] **Step 3: Typecheck**

Run (from `apps/web`): `pnpm typecheck` — portal files clean.

- [ ] **Step 4: Commit**

```bash
git add "apps/web/src/app/(app)/portal/customer"
git commit -m "feat(portal): resolve client by contact email to their organization"
```

---

## Phase 6 — UI

### Task 13: Navigation — single Organizations entry

**Files:**
- Modify: `apps/web/src/components/layout/SidebarNavLinks.tsx`

- [ ] **Step 1: Replace the Customers + Vendors entries**

Remove the two lines for `{ label: 'Customers', href: '/customers', ... }` and `{ label: 'Vendors', href: '/vendors', ... }`. Add a single entry in the sales section:
```ts
  { label: 'Organizations',  href: '/organizations',   Icon: Building2,      roles: [...FULL, ...SALES] },
```
(`Building2` is already imported; `Users` may become unused — remove it from the lucide import if Biome's `noUnusedImports` flags it.)

- [ ] **Step 2: Typecheck + lint**

Run (from `apps/web`): `pnpm typecheck && pnpm lint`
Expected: clean (fix any unused-import error).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/layout/SidebarNavLinks.tsx
git commit -m "feat(nav): replace Customers/Vendors with unified Organizations"
```

### Task 14: OrganizationForm + ContactForm components

**Files:**
- Create: `apps/web/src/components/masters/OrganizationForm.tsx`
- Create: `apps/web/src/components/masters/ContactForm.tsx`

- [ ] **Step 1: Build OrganizationForm from CustomerForm**

Copy `CustomerForm.tsx` to `OrganizationForm.tsx`. Change:
- Import `organizationInputSchema` from `@/server/schemas/organization` (not the deleted customers schema); `formSchema = organizationInputSchema.omit({})` (no `orgId` field — orgId is injected via the action's session, so the form value type is `OrganizationInput` and the action is called as `onSave(values)`).
- Props: `onSave: (values: OrganizationInput) => Promise<{ ok: boolean; error?: string; id?: string }>` and optional `onDeactivate`.
- Add a **Relationship** section with two checkboxes bound to `isCustomer` and `isSupplier` (use `register('isCustomer')` / `register('isSupplier')`).
- Reveal the existing **Commercial** section (credit limit, payment terms) only when `isCustomer` is checked (`useWatch({ control, name: 'isCustomer' })`).
- Add a **Vendor terms** section (MSME checkbox, Udyam reg, TDS section `<select>` with the 7 enum values, supplier payment terms, bank name/number/IFSC) shown only when `isSupplier` is checked.
- On success `router.push('/organizations')`; toasts say "Organization saved."
- Remove the `primaryEmail`/`phone` fields (those live on contacts now).

- [ ] **Step 2: Build ContactForm**

Create `ContactForm.tsx` — a small react-hook-form using `contactInputSchema` with fields: name (required), email, phone, designation, and an `isPrimary` checkbox. Props: `organizationId: string`, `defaultValues?`, `contactId?`, `onSave: (values: ContactInput) => Promise<{ ok: boolean; error?: string }>`. On success, `router.refresh()` and toast "Contact saved." Mirror the input/label/error markup style of CustomerForm.

- [ ] **Step 3: Typecheck**

Run (from `apps/web`): `pnpm typecheck`.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/masters/OrganizationForm.tsx apps/web/src/components/masters/ContactForm.tsx
git commit -m "feat(ui): OrganizationForm (legal entity) + ContactForm"
```

### Task 15: Organizations routes (list, new, detail with Contacts)

**Files:**
- Create: `apps/web/src/app/(app)/organizations/page.tsx`
- Create: `apps/web/src/app/(app)/organizations/new/page.tsx`
- Create: `apps/web/src/app/(app)/organizations/[id]/page.tsx`
- Delete: `apps/web/src/app/(app)/customers/`, `apps/web/src/app/(app)/vendors/`

> Model these on the existing customer/vendor pages before deleting them (read `apps/web/src/app/(app)/customers/page.tsx` and `[id]/page.tsx` for the established server-component pattern: `requireRole`, read `session.user.orgId`, call the query, render a table; the form pages wire the client form to the server action).

- [ ] **Step 1: List page**

Create `organizations/page.tsx`: `requireRole([...FULL, 'sales'])`, read `orgId`, read `searchParams` for `role` (`customer`/`supplier`/undefined) and `search`, call `listOrganizations({ orgId, role, search })`. Render a role filter (links to `?role=customer` / `?role=supplier` / `/organizations`), a search box, and a table: Legal name (link to `/organizations/[id]`), GSTIN, role badges (Customer/Vendor from `isCustomer`/`isSupplier`), `contactCount`. Include a "New organization" link to `/organizations/new`.

- [ ] **Step 2: New page**

Create `organizations/new/page.tsx`: server component rendering `<OrganizationForm onSave={createOrganization} />` (wrap `createOrganization` in a `'use server'` adapter that maps the result to `{ ok, error, id }`). After save the form redirects to `/organizations`.

- [ ] **Step 3: Detail page with Contacts panel**

Create `organizations/[id]/page.tsx`: load `getOrganization(id, orgId)` and `listContacts(id, orgId)`. Render the legal summary + an edit form (`<OrganizationForm defaultValues={...} onSave={updateOrganization.bind(null, id)} onDeactivate={...} />`) and a **Contacts** panel listing contacts (name, email, phone, designation, a "Primary" badge) with an inline `<ContactForm organizationId={id} onSave={createContact.bind(null, id)} />` to add, plus edit/deactivate controls wired to `updateContact`/`deactivateContact`.

- [ ] **Step 4: Replace old routes with redirects, then delete**

Create `apps/web/src/app/(app)/customers/page.tsx` and `vendors/page.tsx` as one-line redirects (`import { redirect } from 'next/navigation'; export default function Page(){ redirect('/organizations?role=customer'); }` and `?role=supplier`), and delete the `new/` and `[id]/` subroutes:
```bash
git rm -r "apps/web/src/app/(app)/customers/new" "apps/web/src/app/(app)/customers/[id]" "apps/web/src/app/(app)/vendors/new" "apps/web/src/app/(app)/vendors/[id]"
```
Delete `CustomerForm.tsx` if nothing else imports it (`grep -rl CustomerForm apps/web/src`): `git rm apps/web/src/components/masters/CustomerForm.tsx`.

- [ ] **Step 5: Typecheck + build**

Run (from `apps/web`): `pnpm typecheck` then `pnpm build`.
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add "apps/web/src/app/(app)"
git commit -m "feat(ui): unified Organizations section with Contacts panel"
```

### Task 16: SalesDocForm — organization + required contact pickers

**Files:**
- Modify: `apps/web/src/components/sales/SalesDocForm.tsx`
- Modify: the sales-doc page(s) that pass `customerOptions` (find via `grep -rln customerOptions apps/web/src/app`)

> Read SalesDocForm.tsx fully first. It currently has `customerId`/`customerName` form fields and a `customerOptions` prop fed to an autocomplete.

- [ ] **Step 1: Rename the party field to organization**

In the form's local zod schema replace `customerId`/`customerName` with `organizationId`/`organizationName` (keep the same `.min(1, 'Select an organization')`). Add `contactId: z.string().min(1, 'Select a contact')`. Rename the prop `customerOptions` → `organizationOptions` and its type. Update the autocomplete `onSelect` to set `organizationId`/`organizationName` and store the selected org (for the place-of-supply label).

- [ ] **Step 2: Add a Contact picker**

Add a new prop `contactOptionsByOrg: Record<string, Array<{ id: string; name: string }>>`. When an organization is selected, render a `<select>` (or the shared Combobox) of that org's contacts bound to `contactId`. If the selected org has no contacts, render an inline notice: "This organization has no contacts. Add one from its page before invoicing." and keep `contactId` empty (form stays invalid).

- [ ] **Step 3: Update the page that renders SalesDocForm**

In the page(s) found above: replace the `listCustomers` call with `listOrganizations({ orgId, role: 'customer' })`, map to `organizationOptions` (`{ id, legalName }`), and build `contactOptionsByOrg` by calling `listContacts` per org (or a single grouped query). Pass both props.

- [ ] **Step 4: Typecheck + build**

Run (from `apps/web`): `pnpm typecheck && pnpm build`.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/sales/SalesDocForm.tsx "apps/web/src/app/(app)/sales"
git commit -m "feat(sales): organization + required contact pickers on sales form"
```

---

## Phase 7 — Seed & tests

### Task 17: Seed a demo organization + primary contact

**Files:**
- Modify: `apps/web/src/db/seed.ts`

- [ ] **Step 1: Replace `seedDemoCustomer`**

Replace the import `import { appCustomer, ... }` with `import { appContact, appOrg, appOrganization, users } from '@/db/schema';` and replace the `seedDemoCustomer` function with:

```ts
async function seedDemoOrganization() {
  const EMAIL = 'anshkumar6400@gmail.com';
  const existing = await db.query.appContact.findFirst({ where: eq(appContact.email, EMAIL) });
  if (existing) return;

  const [org] = await db
    .insert(appOrganization)
    .values({
      orgId: ORG_ID,
      legalName: 'Ansh Kumar Enterprises',
      tradeName: 'Ansh Kumar',
      isCustomer: true,
      placeOfSupplyStateCode: '36',
      billingAddress: { line1: 'Demo Address', city: 'Hyderabad', state: 'Telangana', stateCode: '36', pincode: '500001', country: 'India' },
    })
    .returning({ id: appOrganization.id });

  await db.insert(appContact).values({
    orgId: ORG_ID,
    organizationId: org!.id,
    name: 'Ansh Kumar',
    email: EMAIL,
    isPrimary: true,
  });
  logger.info('Demo organization + primary contact created', { email: EMAIL });
}
```
Update `main()` to call `seedDemoOrganization()` instead of `seedDemoCustomer()`.

- [ ] **Step 2: Run the seed against the dev DB**

Run (from `apps/web`): `pnpm db:seed`
Expected: logs "Demo organization + primary contact created"; no error.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/db/seed.ts
git commit -m "feat(seed): demo customer organization + primary contact"
```

### Task 18: E2E sales flow + full verification

**Files:**
- Modify: `apps/web/e2e/sales-flow.spec.ts`

- [ ] **Step 1: Update the e2e fixture/flow**

Read `e2e/sales-flow.spec.ts`. Wherever it creates/【selects】a customer, update to: create an organization (with `isCustomer`) and a primary contact, then on the sales form select the organization and the contact. Update any API-seed helper under `apps/web/src/app/api/test/seed` similarly (it references `appCustomer`).

- [ ] **Step 2: Run the unit suite**

Run (from `apps/web`): `pnpm test`
Expected: PASS (place-of-supply, contact-schema, sales-doc-schema, bank-csv-parser, plus existing suites).

- [ ] **Step 3: Run typecheck, lint, build**

Run (from `apps/web`): `pnpm typecheck && pnpm lint && pnpm build`
Expected: all clean — **zero** `appCustomer`/`appSupplier`/`customerId`/`supplierId` references remain (verify: `grep -rn "appCustomer\|appSupplier\|\.customerId\|\.supplierId" apps/web/src` returns nothing).

- [ ] **Step 4: Run the e2e suite (if the dev DB + server are available)**

Run (from `apps/web`): `pnpm test:e2e`
Expected: the sales flow passes with the org+contact selection.

- [ ] **Step 5: Commit**

```bash
git add apps/web/e2e apps/web/src/app/api/test/seed
git commit -m "test: e2e + seed-api updated for organization/contact model"
```

---

## Self-Review (completed during authoring)

- **Spec coverage:** organization legal entity (T1), contact table (T1), drop customer/supplier (T1–T8), document repointing + required contact (T2, T9, T10), notifications→primary contact (T10), vendor side (T11), portal by contact email (T12), unified nav (T13), org/contact forms + routes (T14–T15), sales form pickers (T16), seed (T17), tests (T4,T5,T9,T18), drop `pdf_blob_url` (T2), ERP enum (T2). All spec sections map to a task.
- **Placeholder scan:** UI tasks (14–16) describe component edits against files the executor reads first; all data-layer tasks include complete code. No "TBD"/"add validation"-style gaps.
- **Type consistency:** `organizationId`/`contactId` used uniformly across schema (T2), sales schema (T9), actions (T10), portal (T12), form (T16); `customerSnapshot.primaryContact` defined in T10 is the field read by every notification block; `getPrimaryContact`/`getContactByEmail`/`listContacts`/`listOrganizations` signatures match across producer (T6,T7) and consumers (T10,T12,T15,T16).
