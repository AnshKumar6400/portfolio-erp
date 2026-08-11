# Inventory Import + Name Normalization, Vendor-Bill Decouple — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Decouple vendor bills from inventory (manual entry + reference-scan attachment only), and add an Inventory Import feature that parses invoice PDFs server-side, normalizes each line into a canonical name with an in-browser LLM (WebLLM), and posts stock after a human review step — grouping items by normalized name, with manufacturer part numbers kept as reference only.

**Architecture:** Deterministic per-vendor parsers (kept) run server-side and return structured lines. The review screen runs WebLLM (WebGPU) in the browser to turn each messy description into a canonical name, matched against existing item names. On confirm, a server action creates/finds items by `normalized_name` and posts `purchase` stock movements. Vendor bills lose all parsing/inventory side-effects and gain a plain attachment upload.

**Tech Stack:** Next.js 16 (App Router), Drizzle ORM + Postgres, Zod, Vitest (jsdom), Tailwind, `@mlc-ai/web-llm`, `unpdf`.

**Reference spec:** `docs/superpowers/specs/2026-06-04-inventory-import-normalization-design.md`

---

## File Structure

**Created**
- `apps/web/src/lib/normalize/canonical.ts` — pure helpers: `toNormalizedKey`, `preCleanDescription`, `slugifyCode`, `mergeMpnRefs`, `mergeRowsByCanonical`, types.
- `apps/web/src/lib/normalize/prompt.ts` — pure `buildNormalizationPrompt(cleaned, existingNames)`.
- `apps/web/src/lib/normalize/webllm-normalizer.ts` — thin client-only WebLLM wrapper (`createNormalizer`).
- `apps/web/src/server/queries/canonical-names.ts` — `listCanonicalNames(orgId)`.
- `apps/web/src/server/actions/inventory-import.ts` — `confirmInventoryImport` server action + Zod input schema.
- `apps/web/src/app/api/inventory/import/route.ts` — parse-only import endpoint.
- `apps/web/src/app/api/attachments/route.ts` — store-only file upload (PDF/image) for vendor-bill reference scans.
- `apps/web/src/app/(app)/inventory/import/page.tsx` — server wrapper for the import flow.
- `apps/web/src/app/(app)/inventory/import/_InventoryImportClient.tsx` — upload → review → confirm UI.
- `apps/web/tests/unit/normalize/canonical.test.ts`
- `apps/web/tests/unit/normalize/prompt.test.ts`
- `apps/web/src/db/migrations/0008_inventory_normalization.sql`

**Modified**
- `apps/web/src/db/schema.ts` — `app_item`: add `normalized_name`, `mpn_refs`, drop `mpn`/`manufacturer`, add partial unique index; `app_vendor_bill_line`: drop `item_id`.
- `apps/web/src/server/schemas/vendor-bill.ts` — drop `itemId`/`mpn`/`manufacturer`/`partNumber` from the line schema.
- `apps/web/src/server/actions/vendor-bills.ts` — remove `resolveOrCreateItem` + `recordPurchaseStockIn`; simplify `createVendorBill`.
- `apps/web/src/app/(app)/vendor-bills/new/_VendorBillForm.tsx` — remove item-link + identity fields; add reference-scan upload.
- `apps/web/src/app/(app)/vendor-bills/new/page.tsx` — drop `listItems`/items; render form directly.
- `apps/web/src/app/(app)/inventory/page.tsx` — add "Import" button.
- `apps/web/src/lib/env.ts` — remove `AI_API_KEY`/`AI_BASE_URL`/`AI_MODEL`.
- `apps/web/package.json` — add `@mlc-ai/web-llm`.

**Deleted**
- `apps/web/src/server/invoice-parsers/ai-fallback.ts`
- `apps/web/src/app/api/vendor-bills/import/route.ts`
- `apps/web/src/app/(app)/vendor-bills/new/_PdfImportSection.tsx`
- `apps/web/src/app/(app)/vendor-bills/new/_VendorBillPageClient.tsx`

---

## Phase 1 — Normalization helpers (pure, TDD)

### Task 1: Canonical helpers

**Files:**
- Create: `apps/web/src/lib/normalize/canonical.ts`
- Test: `apps/web/tests/unit/normalize/canonical.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/tests/unit/normalize/canonical.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  toNormalizedKey,
  preCleanDescription,
  slugifyCode,
  mergeMpnRefs,
  mergeRowsByCanonical,
  type MpnRef,
} from '@/lib/normalize/canonical';

describe('toNormalizedKey', () => {
  it('lowercases, trims, and collapses whitespace', () => {
    expect(toNormalizedKey('  Resistor   10K  ')).toBe('resistor 10k');
  });
  it('treats differently-cased same names as equal keys', () => {
    expect(toNormalizedKey('ESP32')).toBe(toNormalizedKey('esp32'));
  });
});

describe('preCleanDescription', () => {
  it('collapses whitespace and caps length at 200', () => {
    expect(preCleanDescription('RES  10k\n0805')).toBe('RES 10k 0805');
    expect(preCleanDescription('x'.repeat(300)).length).toBe(200);
  });
});

describe('slugifyCode', () => {
  it('uppercases and dash-joins alphanumerics', () => {
    expect(slugifyCode('Resistor 10k')).toBe('RESISTOR-10K');
  });
  it('falls back to ITEM for empty input', () => {
    expect(slugifyCode('!!!')).toBe('ITEM');
  });
});

describe('mergeMpnRefs', () => {
  const seenAt = '2026-06-04T00:00:00.000Z';
  it('appends a new mpn ref', () => {
    const out = mergeMpnRefs([], { mpn: 'ABC-1', manufacturer: 'Yageo' }, seenAt);
    expect(out).toEqual([{ mpn: 'ABC-1', manufacturer: 'Yageo', seenAt }]);
  });
  it('dedupes case-insensitively by mpn', () => {
    const existing: MpnRef[] = [{ mpn: 'ABC-1', manufacturer: 'Yageo', seenAt }];
    expect(mergeMpnRefs(existing, { mpn: 'abc-1', manufacturer: 'X' }, seenAt)).toEqual(existing);
  });
  it('ignores blank mpn', () => {
    expect(mergeMpnRefs([], { mpn: '', manufacturer: 'X' }, seenAt)).toEqual([]);
  });
});

describe('mergeRowsByCanonical', () => {
  it('sums qty for rows with the same canonical name (case-insensitive)', () => {
    const rows = [
      { canonicalName: 'Resistor 10k', qty: 2, mpn: 'A', manufacturer: 'Yageo' },
      { canonicalName: 'resistor 10k', qty: 1, mpn: 'B', manufacturer: 'Vishay' },
      { canonicalName: 'Resistor 30k', qty: 1 },
    ];
    const out = mergeRowsByCanonical(rows);
    expect(out).toHaveLength(2);
    const tenK = out.find((r) => r.key === 'resistor 10k');
    expect(tenK?.qty).toBe(3);
    expect(tenK?.refs).toEqual([
      { mpn: 'A', manufacturer: 'Yageo' },
      { mpn: 'B', manufacturer: 'Vishay' },
    ]);
    expect(tenK?.displayName).toBe('Resistor 10k');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @rapidcircuitry/web exec vitest run tests/unit/normalize/canonical.test.ts`
Expected: FAIL — cannot find module `@/lib/normalize/canonical`.

- [ ] **Step 3: Write minimal implementation**

Create `apps/web/src/lib/normalize/canonical.ts`:

```ts
/**
 * Pure helpers for inventory name normalization and grouping.
 * No DB, no I/O — unit-testable in isolation.
 */

export interface MpnRef {
  mpn: string;
  manufacturer: string | null;
  seenAt: string; // ISO timestamp
}

/** Match key for grouping: lowercase, trimmed, single-spaced. */
export function toNormalizedKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Conservative clean-up of a raw vendor description (LLM input / manual fallback). */
export function preCleanDescription(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 200);
}

/** Generate an ERP item code from a canonical name. Leaves room for a -NN suffix. */
export function slugifyCode(name: string): string {
  const base = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (base || 'ITEM').slice(0, 56);
}

/** Append a {mpn, manufacturer} reference unless that mpn is already present. */
export function mergeMpnRefs(
  existing: MpnRef[],
  incoming: { mpn?: string | null; manufacturer?: string | null },
  seenAt: string,
): MpnRef[] {
  const mpn = incoming.mpn?.trim();
  if (!mpn) return existing;
  if (existing.some((r) => r.mpn.toUpperCase() === mpn.toUpperCase())) return existing;
  return [...existing, { mpn, manufacturer: incoming.manufacturer?.trim() || null, seenAt }];
}

export interface ConfirmRowInput {
  canonicalName: string;
  qty: number;
  unitRate?: number;
  hsnSac?: string;
  mpn?: string;
  manufacturer?: string;
}

export interface MergedRow {
  key: string;           // normalized key
  displayName: string;   // first-seen canonical display name
  qty: number;
  unitRate?: number;
  hsnSac?: string;
  refs: { mpn?: string; manufacturer?: string }[];
}

/** Group confirm rows by normalized key, summing qty and collecting mfg# refs. */
export function mergeRowsByCanonical(rows: ConfirmRowInput[]): MergedRow[] {
  const byKey = new Map<string, MergedRow>();
  for (const row of rows) {
    const key = toNormalizedKey(row.canonicalName);
    if (!key) continue;
    const existing = byKey.get(key);
    if (existing) {
      existing.qty += row.qty;
      if (existing.unitRate === undefined && row.unitRate !== undefined) existing.unitRate = row.unitRate;
      if (!existing.hsnSac && row.hsnSac) existing.hsnSac = row.hsnSac;
      if (row.mpn || row.manufacturer) existing.refs.push({ mpn: row.mpn, manufacturer: row.manufacturer });
    } else {
      byKey.set(key, {
        key,
        displayName: row.canonicalName.trim(),
        qty: row.qty,
        unitRate: row.unitRate,
        hsnSac: row.hsnSac,
        refs: row.mpn || row.manufacturer ? [{ mpn: row.mpn, manufacturer: row.manufacturer }] : [],
      });
    }
  }
  return [...byKey.values()];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @rapidcircuitry/web exec vitest run tests/unit/normalize/canonical.test.ts`
Expected: PASS (all cases).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/normalize/canonical.ts apps/web/tests/unit/normalize/canonical.test.ts
git commit -m "feat(normalize): add pure canonical-name + mpn-ref helpers"
```

---

### Task 2: Normalization prompt builder

**Files:**
- Create: `apps/web/src/lib/normalize/prompt.ts`
- Test: `apps/web/tests/unit/normalize/prompt.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/tests/unit/normalize/prompt.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildNormalizationPrompt } from '@/lib/normalize/prompt';

describe('buildNormalizationPrompt', () => {
  it('includes the cleaned description in the user message', () => {
    const { user } = buildNormalizationPrompt('CRGCQ0805 Yageo 10k resistor', []);
    expect(user).toContain('CRGCQ0805 Yageo 10k resistor');
  });

  it('lists existing names so the model can reuse them', () => {
    const { user } = buildNormalizationPrompt('10k res', ['Resistor 10k', 'ESP32']);
    expect(user).toContain('Resistor 10k');
    expect(user).toContain('ESP32');
  });

  it('omits the existing-names block when there are none', () => {
    const { user } = buildNormalizationPrompt('10k res', []);
    expect(user.toLowerCase()).not.toContain('existing item names');
  });

  it('system prompt states the company grouping convention', () => {
    const { system } = buildNormalizationPrompt('x', []);
    expect(system).toMatch(/canonical/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @rapidcircuitry/web exec vitest run tests/unit/normalize/prompt.test.ts`
Expected: FAIL — cannot find module `@/lib/normalize/prompt`.

- [ ] **Step 3: Write minimal implementation**

Create `apps/web/src/lib/normalize/prompt.ts`:

```ts
/**
 * Builds the system+user messages for canonicalizing one item description.
 * Pure string assembly — no model calls here.
 */

const SYSTEM = `You normalize electronic-component descriptions into a short CANONICAL item name used to group stock.

Rules:
- Return ONLY the canonical name, nothing else. No quotes, no explanation.
- Keep the distinguishing value: "Resistor 10k" and "Resistor 30k" are DIFFERENT items.
- Collapse model/package/manufacturer variants of the same part into ONE family name:
  e.g. every ESP32 variant (ESP32-WROOM-32, ESP32-S, ESP32 dev board) -> "ESP32".
- Ignore vendor SKUs, catalog numbers, packaging, and reel/cut-tape notes.
- If an existing item name already fits, REUSE it exactly (same spelling/case).
- Prefer concise Title Case, e.g. "Resistor 10k", "Capacitor 100nF", "ESP32".`;

export function buildNormalizationPrompt(
  cleaned: string,
  existingNames: string[],
): { system: string; user: string } {
  const existingBlock =
    existingNames.length > 0
      ? `Existing item names (reuse one if it fits):\n${existingNames.map((n) => `- ${n}`).join('\n')}\n\n`
      : '';
  const user = `${existingBlock}Description:\n${cleaned}\n\nCanonical name:`;
  return { system: SYSTEM, user };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @rapidcircuitry/web exec vitest run tests/unit/normalize/prompt.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/normalize/prompt.ts apps/web/tests/unit/normalize/prompt.test.ts
git commit -m "feat(normalize): add canonicalization prompt builder"
```

---

## Phase 2 — Data model

### Task 3: Schema changes + migration

**Files:**
- Modify: `apps/web/src/db/schema.ts:487-509` (app_item), `:704-721` (app_vendor_bill_line)
- Create: `apps/web/src/db/migrations/0008_inventory_normalization.sql`

- [ ] **Step 1: Add imports for index + sql (if missing)**

At the top of `apps/web/src/db/schema.ts`, ensure `uniqueIndex` and `sql` are imported from `drizzle-orm/pg-core` and `drizzle-orm` respectively. Check the existing import lines and add what's missing:

```ts
import { sql } from 'drizzle-orm';
// in the drizzle-orm/pg-core import list, add: uniqueIndex
```

(If `sql` is already imported elsewhere in the file, do not duplicate it.)

- [ ] **Step 2: Replace the `app_item` table definition**

Replace the `appItem` table (lines 487-509) with this — drops `mpn`/`manufacturer`, adds `normalizedName` + `mpnRefs`, and a partial unique index via the table-extras callback:

```ts
export const appItem = pgTable(
  'app_item',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => appOrg.id),
    code: varchar('code', { length: 64 }).notNull().unique(),
    name: varchar('name', { length: 255 }).notNull(),
    /** Grouping key: lowercase canonical form of `name` (e.g. "resistor 10k"). */
    normalizedName: varchar('normalized_name', { length: 255 }),
    type: itemType('type').notNull(),
    hsnSac: varchar('hsn_sac', { length: 16 }).notNull(),
    defaultRate: decimal('default_rate', { precision: 14, scale: 2 }).notNull().default('0'),
    gstRate: decimal('gst_rate', { precision: 5, scale: 2 }).notNull().default('18'),
    businessUnit: businessUnit('business_unit').notNull(),
    description: text('description'),
    /** Reference-only list of manufacturer part numbers seen for this item. */
    mpnRefs: jsonb('mpn_refs').$type<{ mpn: string; manufacturer: string | null; seenAt: string }[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    isActive: boolean('is_active').notNull().default(true),
    erpExternalId: varchar('erp_external_id', { length: 64 }),
    createdBy: text('created_by').references(() => users.id),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    normalizedNameUq: uniqueIndex('app_item_org_normalized_name_uq')
      .on(t.orgId, t.normalizedName)
      .where(sql`${t.normalizedName} IS NOT NULL`),
  }),
);
```

- [ ] **Step 3: Drop `item_id` from `app_vendor_bill_line`**

In the `appVendorBillLine` table (line 709), delete this line:

```ts
  itemId: uuid('item_id').references(() => appItem.id),
```

- [ ] **Step 4: Write the migration SQL**

Create `apps/web/src/db/migrations/0008_inventory_normalization.sql` (idempotent, matching the 0006/0007 style):

```sql
-- Migration: inventory normalization + vendor-bill decouple
-- 1. app_item: add normalized_name + mpn_refs, drop mpn/manufacturer
ALTER TABLE "app_item" ADD COLUMN IF NOT EXISTS "normalized_name" varchar(255);
ALTER TABLE "app_item" ADD COLUMN IF NOT EXISTS "mpn_refs" jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "app_item" DROP COLUMN IF EXISTS "mpn";
ALTER TABLE "app_item" DROP COLUMN IF EXISTS "manufacturer";

-- Unique grouping key per org (partial: ignores NULLs on legacy rows)
CREATE UNIQUE INDEX IF NOT EXISTS "app_item_org_normalized_name_uq"
  ON "app_item" ("org_id", "normalized_name")
  WHERE "normalized_name" IS NOT NULL;

-- 2. app_vendor_bill_line: drop the inventory link
ALTER TABLE "app_vendor_bill_line" DROP COLUMN IF EXISTS "item_id";
```

- [ ] **Step 5: Apply the migration and typecheck**

Apply against your dev database. This project keeps `schema.ts` as the source of truth and applies via push:

Run: `pnpm --filter @rapidcircuitry/web db:push`
Expected: drizzle-kit reports adding `normalized_name`/`mpn_refs`, dropping `mpn`/`manufacturer`/`item_id`, and creating the unique index. It may prompt to confirm column drops — confirm (no data exists yet).

Then: `pnpm --filter @rapidcircuitry/web typecheck`
Expected: FAILS in `vendor-bills.ts`, `vendor-bill.ts`, `_PdfImportSection.tsx`, `_VendorBillForm.tsx` (they still reference removed columns/fields). These are fixed in Phase 3 — that's expected at this step.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/db/schema.ts apps/web/src/db/migrations/0008_inventory_normalization.sql
git commit -m "feat(schema): normalized_name + mpn_refs on app_item; drop mpn/manufacturer/item_id"
```

---

## Phase 3 — Decouple vendor bills

### Task 4: Trim the vendor-bill line schema

**Files:**
- Modify: `apps/web/src/server/schemas/vendor-bill.ts:3-16`
- Test: `apps/web/tests/server/vendor-bills.test.ts` (already exists; stays green)

- [ ] **Step 1: Replace `vendorBillLineSchema`**

Replace lines 3-16 of `apps/web/src/server/schemas/vendor-bill.ts` with:

```ts
export const vendorBillLineSchema = z.object({
  description: z.string().min(1, 'Description is required'),
  hsnSac: z.string().min(4, 'HSN/SAC must be at least 4 characters'),
  qty: z.number().positive('Quantity must be greater than zero'),
  unitRate: z.number().positive('Unit rate must be greater than zero'),
  gstRate: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18), z.literal(28)]),
});
```

- [ ] **Step 2: Run the existing schema test**

Run: `pnpm --filter @rapidcircuitry/web exec vitest run tests/server/vendor-bills.test.ts`
Expected: PASS — `validLine`/`validInput` never used the removed fields.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/server/schemas/vendor-bill.ts
git commit -m "refactor(vendor-bill): drop itemId/mpn/manufacturer/partNumber from line schema"
```

---

### Task 5: Simplify the `createVendorBill` server action

**Files:**
- Modify: `apps/web/src/server/actions/vendor-bills.ts`

- [ ] **Step 1: Remove `resolveOrCreateItem`**

Delete the entire `resolveOrCreateItem` function (lines 16-104, the block from the `// ---` header through the closing brace) and the now-unused `DbOrTx` type.

- [ ] **Step 2: Remove `recordPurchaseStockIn` and its types**

Delete the `recordPurchaseStockIn` function (lines 277-335) including its `// ---` header, and the `ComputedLine` type just above it.

- [ ] **Step 3: Simplify imports**

Update the imports at the top of the file: drop `appItem` and `appStockMovement` (no longer referenced). Keep `appVendorBill`, `appVendorBillLine`, `requireRole`, `db`, `logger`, `getVendorById`, `getPrimaryContact`, the vendor-bill schema imports, `and`/`eq`, and `revalidatePath`. Also drop `VendorBillLineInput` from the schema import if unused after edits.

```ts
import { appVendorBill, appVendorBillLine } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { getVendorById } from '@/server/queries/vendors';
import { getPrimaryContact } from '@/server/queries/contacts';
import { type VendorBillInput, vendorBillInputSchema } from '@/server/schemas/vendor-bill';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
```

- [ ] **Step 4: Replace the `computedLines` map and the transaction block**

In `createVendorBill`, replace the `computedLines` map (lines 146-173) so it no longer carries `_mpn`/`_manufacturer`/`_partNumber`/`_lineInput`/`itemId`:

```ts
  const computedLines = data.lines.map((line, idx) => {
    const taxableValue = round2(line.qty * line.unitRate);
    const gstAmount = round2((taxableValue * line.gstRate) / 100);
    const cgstAmount = isInterState ? 0 : round2(gstAmount / 2);
    const sgstAmount = isInterState ? 0 : round2(gstAmount - cgstAmount);
    const igstAmount = isInterState ? gstAmount : 0;
    const lineTotal = round2(taxableValue + cgstAmount + sgstAmount + igstAmount);

    return {
      description: line.description,
      hsnSac: line.hsnSac,
      qty: line.qty.toString(),
      unitRate: line.unitRate.toString(),
      taxableValue: taxableValue.toFixed(2),
      gstRate: line.gstRate.toString(),
      cgstAmount: cgstAmount.toFixed(2),
      sgstAmount: sgstAmount.toFixed(2),
      igstAmount: igstAmount.toFixed(2),
      lineTotal: lineTotal.toFixed(2),
      position: idx + 1,
    };
  });
```

Then replace the whole `try { const { newId, stockLines } = await db.transaction(...) ... }` block (lines 190-274) with this simplified version (no item resolution, no stock-in):

```ts
  try {
    const newId = await db.transaction(async (tx) => {
      const [billRow] = await tx
        .insert(appVendorBill)
        .values({
          orgId: ORG_ID,
          billNumber: data.billNumber.trim(),
          organizationId: data.organizationId,
          contactId: resolvedContactId,
          supplierSnapshot,
          billDate: new Date(data.billDate),
          dueDate: new Date(data.dueDate),
          poId: data.poId ?? null,
          attachmentPath: data.attachmentPath ?? null,
          subtotal: subtotal.toFixed(2),
          cgst: cgst.toFixed(2),
          sgst: sgst.toFixed(2),
          igst: igst.toFixed(2),
          total: total.toFixed(2),
          status: 'draft',
          notes: data.notes ?? null,
          createdBy: session.user.id,
        })
        .returning({ id: appVendorBill.id });

      const billId = billRow?.id ?? '';
      if (!billId) throw new Error('Failed to insert vendor bill');

      await tx.insert(appVendorBillLine).values(
        computedLines.map((l) => ({ ...l, billId })),
      );

      return billId;
    });

    revalidatePath('/vendor-bills');
    return { ok: true, id: newId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to create vendor bill',
    };
  }
```

- [ ] **Step 5: Typecheck this file's module graph**

Run: `pnpm --filter @rapidcircuitry/web typecheck`
Expected: `vendor-bills.ts` errors are gone. Remaining errors are only in `_PdfImportSection.tsx` / `_VendorBillForm.tsx` / `_VendorBillPageClient.tsx` (fixed next).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/server/actions/vendor-bills.ts
git commit -m "refactor(vendor-bill): remove inventory item resolution and stock-in"
```

---

### Task 6: Reference-scan upload route

**Files:**
- Create: `apps/web/src/app/api/attachments/route.ts`

- [ ] **Step 1: Write the route**

Create `apps/web/src/app/api/attachments/route.ts` — stores a PDF or image and returns the relative path. No parsing.

```ts
/**
 * POST /api/attachments
 *
 * Stores a single uploaded file (PDF or image) under UPLOADS_DIR/references/
 * and returns its relative path. Used for vendor-bill reference scans — no
 * parsing or inventory side-effects. Role-gated: ceo | accountant.
 */

import { auth } from '@/lib/auth';
import { env } from '@/lib/env';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve, extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';

const ALLOWED_ROLES = new Set(['ceo', 'accountant']);
const ALLOWED_EXT = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp']);

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!ALLOWED_ROLES.has(session.user.role)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid multipart form data' }, { status: 400 });
  }

  const fileEntry = formData.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return NextResponse.json({ ok: false, error: 'No file uploaded (field name: file)' }, { status: 400 });
  }

  const file = fileEntry as File;
  const ext = extname(file.name).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    return NextResponse.json({ ok: false, error: 'Only PDF or image files are accepted' }, { status: 400 });
  }

  const dir = join(resolve(env.UPLOADS_DIR), 'references');
  await mkdir(dir, { recursive: true });

  const fileName = `${randomUUID()}${ext}`;
  const relativePath = `references/${fileName}`;
  await writeFile(join(dir, fileName), Buffer.from(await file.arrayBuffer()));

  return NextResponse.json({ ok: true, attachmentPath: relativePath });
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @rapidcircuitry/web typecheck`
Expected: no new errors from this file.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/api/attachments/route.ts
git commit -m "feat(vendor-bill): add store-only attachment upload route"
```

---

### Task 7: Rework the vendor-bill form + page (remove parsing/items, add reference upload)

**Files:**
- Modify: `apps/web/src/app/(app)/vendor-bills/new/_VendorBillForm.tsx`
- Modify: `apps/web/src/app/(app)/vendor-bills/new/page.tsx`
- Delete: `apps/web/src/app/(app)/vendor-bills/new/_PdfImportSection.tsx`
- Delete: `apps/web/src/app/(app)/vendor-bills/new/_VendorBillPageClient.tsx`

- [ ] **Step 1: Delete the two now-unused client files**

```bash
git rm apps/web/src/app/(app)/vendor-bills/new/_PdfImportSection.tsx apps/web/src/app/(app)/vendor-bills/new/_VendorBillPageClient.tsx
```

- [ ] **Step 2: Edit `_VendorBillForm.tsx` — remove item linking + identity fields**

Apply these edits:

(a) Remove the `ItemLookup` import line:
```ts
import { ItemLookup, type ItemOption } from '@/components/sales/ItemLookup';
```

(b) In `interface LineRow`, remove `itemId`, `itemLabel`, `mpn`, `manufacturer`, `partNumber`. Result:
```ts
interface LineRow {
  description: string;
  hsnSac: string;
  qty: string;
  unitRate: string;
  gstRate: 0 | 5 | 12 | 18 | 28;
}
```

(c) In `VendorBillFormDefaults.lines[]`, remove `itemId`, `mpn`, `manufacturer`, `partNumber`. Result:
```ts
  lines: {
    description: string;
    hsnSac: string;
    qty: string;
    unitRate?: string;
    gstRate?: 0 | 5 | 12 | 18 | 28;
  }[];
```

(d) Update `emptyLine()`:
```ts
function emptyLine(): LineRow {
  return { description: '', hsnSac: '', qty: '1', unitRate: '0', gstRate: 18 };
}
```

(e) Update `initialLines` to drop the removed fields:
```ts
  const initialLines: LineRow[] = React.useMemo(() => {
    if (defaultValues?.lines?.length) {
      return defaultValues.lines.map((l) => ({
        description: l.description,
        hsnSac: l.hsnSac ?? '',
        qty: l.qty,
        unitRate: l.unitRate ?? '0',
        gstRate: (l.gstRate ?? 18) as 0 | 5 | 12 | 18 | 28,
      }));
    }
    return [emptyLine()];
  }, [defaultValues]);
```

(f) Remove `items` from props. Update the interface and signature:
```ts
export interface VendorBillFormProps {
  suppliers: VendorOption[];
  defaultValues?: VendorBillFormDefaults;
}

export function VendorBillForm({ suppliers, defaultValues }: VendorBillFormProps) {
```

(g) Add an attachment state near the other `useState`s (after `notes`):
```ts
  const [attachmentPath, setAttachmentPath] = React.useState<string | undefined>(
    defaultValues?.attachmentPath,
  );
  const [isUploading, setIsUploading] = React.useState(false);
  const [uploadName, setUploadName] = React.useState<string | null>(null);
```

(h) Add the upload handler above `handleSubmit`:
```ts
  async function handleReferenceUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/attachments', { method: 'POST', body: fd });
      const data = (await res.json()) as { ok: boolean; attachmentPath?: string; error?: string };
      if (!data.ok || !data.attachmentPath) {
        toast.error(data.error ?? 'Upload failed');
        return;
      }
      setAttachmentPath(data.attachmentPath);
      setUploadName(file.name);
      toast.success('Reference scan attached.');
    } catch {
      toast.error('Upload failed. Please try again.');
    } finally {
      setIsUploading(false);
    }
  }
```

(i) In `handleSubmit`'s `payload`, use the `attachmentPath` state and drop the removed line fields:
```ts
      attachmentPath: attachmentPath,
      lines: lines.map((l) => ({
        description: l.description.trim(),
        hsnSac: l.hsnSac.trim(),
        qty: Number(l.qty),
        unitRate: Number(l.unitRate),
        gstRate: l.gstRate,
      })),
```

(j) Replace the entire "Item / Service" `<div className="space-y-1.5">...<ItemLookup .../></div>` block (the one inside the line loop) with nothing — delete it. The description/HSN grid below it stays.

(k) Add a reference-scan upload card between the "Bill details" Card and the "Line items" Card (right after the closing `</Card>` of Bill details):
```tsx
      {/* ── Section: Reference scan ── */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Reference scan (optional)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            disabled={isPending || isUploading}
            onChange={handleReferenceUpload}
            className="block text-sm text-muted-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-input file:bg-background file:text-sm file:font-medium file:cursor-pointer hover:file:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
          />
          {isUploading && <p className="text-xs text-muted-foreground">Uploading…</p>}
          {attachmentPath && !isUploading && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">
              Attached: {uploadName ?? attachmentPath}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Attach the supplier invoice/scan for reference. Inventory is updated separately via
            Inventory → Import.
          </p>
        </CardContent>
      </Card>
```

- [ ] **Step 3: Edit `page.tsx` — drop items/listItems and render the form directly**

Replace `apps/web/src/app/(app)/vendor-bills/new/page.tsx` with:

```tsx
import { Button } from '@/components/ui/button';
import type { VendorOption } from '@/components/shared/VendorLookup';
import { requireRole } from '@/lib/auth';
import { listVendors } from '@/server/queries/vendors';
import { getPurchaseOrderById } from '@/server/queries/purchase-orders';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { VendorBillForm, type VendorBillFormDefaults } from './_VendorBillForm';

export const metadata = { title: 'New vendor bill' };

interface PageProps {
  searchParams: Promise<{ fromPo?: string }>;
}

export default async function NewVendorBillPage({ searchParams }: PageProps) {
  await requireRole(['ceo', 'accountant']).catch(() => redirect('/vendor-bills'));

  const { fromPo } = await searchParams;

  let suppliers: VendorOption[] = [];
  try {
    const vendors = await listVendors({ activeOnly: true });
    suppliers = vendors.map((v) => ({
      id: v.id,
      legalName: v.legalName,
      tradeName: v.tradeName,
      gstin: v.gstin,
    }));
  } catch {
    /* silently pass empty array — form shows appropriate message */
  }

  let defaultValues: VendorBillFormDefaults | undefined;
  if (fromPo) {
    try {
      const po = await getPurchaseOrderById(fromPo);
      if (po) {
        defaultValues = {
          organizationId: po.organizationId,
          poId: po.id,
          lines: po.lines.map((l) => ({
            description: l.description,
            hsnSac: l.hsnSac,
            qty: String(l.qty),
          })),
        };
      }
    } catch {
      /* if PO load fails, fall through to blank form */
    }
  }

  const subtitle = defaultValues?.poId
    ? 'Pre-filled from purchase order — enter rates and amounts.'
    : 'Enter bill details manually. Optionally attach a reference scan.';

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href={fromPo ? `/purchase-orders/${fromPo}` : '/vendor-bills'}>
            <ChevronLeft className="size-4" />
            Back
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-semibold">New Vendor Bill</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
      </div>

      <VendorBillForm suppliers={suppliers} defaultValues={defaultValues} />
    </div>
  );
}
```

- [ ] **Step 4: Delete the old import route**

```bash
git rm apps/web/src/app/api/vendor-bills/import/route.ts
```

- [ ] **Step 5: Typecheck**

Run: `pnpm --filter @rapidcircuitry/web typecheck`
Expected: PASS for all vendor-bill files. (If `ItemOption` is now unused anywhere, remove its import.)

- [ ] **Step 6: Commit**

```bash
git add -A apps/web/src/app/\(app\)/vendor-bills apps/web/src/app/api/vendor-bills
git commit -m "feat(vendor-bill): manual entry + reference-scan upload; remove PDF parsing UI"
```

---

## Phase 4 — Inventory Import

### Task 8: Remove AI fallback + env vars

**Files:**
- Delete: `apps/web/src/server/invoice-parsers/ai-fallback.ts`
- Modify: `apps/web/src/lib/env.ts:88-92`

- [ ] **Step 1: Delete the AI fallback module**

```bash
git rm apps/web/src/server/invoice-parsers/ai-fallback.ts
```

- [ ] **Step 2: Remove AI env vars**

In `apps/web/src/lib/env.ts`, delete lines 88-92 (the `AI invoice extraction` comment and the `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` entries).

- [ ] **Step 3: Confirm nothing else references the AI symbols**

Run: `pnpm --filter @rapidcircuitry/web exec grep -rn "AI_API_KEY\|AI_BASE_URL\|AI_MODEL\|ai-fallback\|extractInvoiceWithAI" src` (or use the editor search).
Expected: no matches.

- [ ] **Step 4: Typecheck**

Run: `pnpm --filter @rapidcircuitry/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/env.ts apps/web/src/server/invoice-parsers/ai-fallback.ts
git commit -m "chore: remove OpenAI invoice fallback and AI_* env vars"
```

---

### Task 9: Canonical-names query + inventory import parse route

**Files:**
- Create: `apps/web/src/server/queries/canonical-names.ts`
- Create: `apps/web/src/app/api/inventory/import/route.ts`

- [ ] **Step 1: Write the query**

Create `apps/web/src/server/queries/canonical-names.ts`:

```ts
import 'server-only';
import { appItem } from '@/db/schema';
import { db } from '@/lib/db';
import { and, eq, isNotNull } from 'drizzle-orm';

/** Distinct canonical display names for the org's grouped items (for LLM context). */
export async function listCanonicalNames(orgId: string): Promise<string[]> {
  const rows = await db
    .select({ name: appItem.name })
    .from(appItem)
    .where(and(eq(appItem.orgId, orgId), isNotNull(appItem.normalizedName)))
    .orderBy(appItem.name)
    .limit(500);
  return rows.map((r) => r.name);
}
```

- [ ] **Step 2: Write the import route**

Create `apps/web/src/app/api/inventory/import/route.ts` — stores the PDF, parses deterministically, returns lines + existing names. No AI.

```ts
/**
 * POST /api/inventory/import
 *
 * Multipart upload with a `file` field (PDF). Stores the file, extracts text,
 * runs the deterministic per-vendor parser, and returns the parsed lines plus
 * the org's existing canonical names (for in-browser normalization context).
 * Unknown vendors return source:'manual' with empty lines. Role-gated.
 */

import { auth } from '@/lib/auth';
import { env } from '@/lib/env';
import { extractPdfText, parseInvoice } from '@/server/invoice-parsers';
import { listCanonicalNames } from '@/server/queries/canonical-names';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';

const ALLOWED_ROLES = new Set(['ceo', 'engineer', 'accountant', 'pm', 'ca']);

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!ALLOWED_ROLES.has(session.user.role)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) {
    return NextResponse.json({ ok: false, error: 'No company assigned' }, { status: 400 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid multipart form data' }, { status: 400 });
  }

  const fileEntry = formData.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return NextResponse.json({ ok: false, error: 'No file uploaded (field name: file)' }, { status: 400 });
  }
  const file = fileEntry as File;
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    return NextResponse.json({ ok: false, error: 'Only PDF files are accepted' }, { status: 400 });
  }

  const dir = join(resolve(env.UPLOADS_DIR), 'invoices');
  await mkdir(dir, { recursive: true });
  const fileName = `${randomUUID()}.pdf`;
  const relativePath = `invoices/${fileName}`;
  const bytes = await file.arrayBuffer();
  await writeFile(join(dir, fileName), Buffer.from(bytes));

  let text: string;
  try {
    text = await extractPdfText(new Uint8Array(bytes));
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: `PDF text extraction failed: ${err instanceof Error ? err.message : String(err)}` },
      { status: 422 },
    );
  }

  const existingNames = await listCanonicalNames(orgId);
  const parsed = parseInvoice(text);

  if (parsed) {
    const lines = parsed.lines.map((l) => ({
      description: l.description,
      qty: l.qty,
      unitRate: l.unitRate,
      hsnSac: l.hsnSac,
      mpn: l.mpn,
      manufacturer: l.manufacturer,
    }));
    return NextResponse.json({
      ok: true,
      source: 'parser' as const,
      lines,
      existingNames,
      attachmentPath: relativePath,
    });
  }

  return NextResponse.json({
    ok: true,
    source: 'manual' as const,
    lines: [],
    existingNames,
    attachmentPath: relativePath,
  });
}
```

- [ ] **Step 3: Typecheck**

Run: `pnpm --filter @rapidcircuitry/web typecheck`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/server/queries/canonical-names.ts apps/web/src/app/api/inventory/import/route.ts
git commit -m "feat(inventory): parse-only import route + canonical-names query"
```

---

### Task 10: `confirmInventoryImport` server action

**Files:**
- Create: `apps/web/src/server/actions/inventory-import.ts`

- [ ] **Step 1: Write the action**

Create `apps/web/src/server/actions/inventory-import.ts`:

```ts
'use server';

import { appItem, appStockMovement } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import {
  mergeMpnRefs,
  mergeRowsByCanonical,
  slugifyCode,
  toNormalizedKey,
  type MpnRef,
} from '@/lib/normalize/canonical';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

export const inventoryImportConfirmSchema = z.object({
  /** Client-generated uuid; makes re-confirming the same import idempotent. */
  importRef: z.string().uuid(),
  attachmentPath: z.string().max(255).optional(),
  rows: z
    .array(
      z.object({
        canonicalName: z.string().min(1).max(255),
        qty: z.number().positive(),
        unitRate: z.number().nonnegative().optional(),
        hsnSac: z.string().max(16).optional(),
        mpn: z.string().max(128).optional(),
        manufacturer: z.string().max(255).optional(),
      }),
    )
    .min(1, 'At least one row is required'),
});

export type InventoryImportConfirmInput = z.infer<typeof inventoryImportConfirmSchema>;

type ConfirmResult = { ok: true; itemsTouched: number } | { ok: false; error: string };

/** Generate a unique global code from a base slug, appending -2, -3, … on collision. */
async function uniqueCode(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  base: string,
): Promise<string> {
  for (let i = 1; i < 100; i++) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    const [hit] = await tx.select({ id: appItem.id }).from(appItem).where(eq(appItem.code, candidate)).limit(1);
    if (!hit) return candidate;
  }
  return `${base}-${Date.now()}`;
}

export async function confirmInventoryImport(
  input: InventoryImportConfirmInput,
): Promise<ConfirmResult> {
  let session;
  try {
    session = await requireRole(['ceo', 'engineer', 'accountant', 'pm', 'ca']);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = inventoryImportConfirmSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
  }
  const { importRef, attachmentPath, rows } = parsed.data;

  const seenAt = new Date().toISOString();
  const merged = mergeRowsByCanonical(rows);

  try {
    const itemsTouched = await db.transaction(async (tx) => {
      // Idempotency: if this import was already posted, do nothing.
      const existing = await tx
        .select({ id: appStockMovement.id })
        .from(appStockMovement)
        .where(
          and(
            eq(appStockMovement.orgId, orgId),
            eq(appStockMovement.refType, 'inventory_import'),
            eq(appStockMovement.refId, importRef),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        logger.info('Inventory import already posted; skipping', { importRef });
        return 0;
      }

      let count = 0;
      for (const row of merged) {
        const key = toNormalizedKey(row.displayName);

        // Find existing item by normalized_name.
        const [found] = await tx
          .select({ id: appItem.id, mpnRefs: appItem.mpnRefs })
          .from(appItem)
          .where(and(eq(appItem.orgId, orgId), eq(appItem.normalizedName, key)))
          .limit(1);

        let itemId: string;
        if (found) {
          itemId = found.id;
          // Append any new mfg# refs.
          let refs: MpnRef[] = found.mpnRefs ?? [];
          for (const r of row.refs) refs = mergeMpnRefs(refs, r, seenAt);
          if (refs !== (found.mpnRefs ?? [])) {
            await tx.update(appItem).set({ mpnRefs: refs, updatedAt: new Date() }).where(eq(appItem.id, itemId));
          }
        } else {
          const code = await uniqueCode(tx, slugifyCode(row.displayName));
          let refs: MpnRef[] = [];
          for (const r of row.refs) refs = mergeMpnRefs(refs, r, seenAt);
          const [created] = await tx
            .insert(appItem)
            .values({
              orgId,
              code,
              name: row.displayName.slice(0, 255),
              normalizedName: key,
              type: 'product',
              hsnSac: row.hsnSac?.trim() || '00000000',
              defaultRate: (row.unitRate ?? 0).toFixed(2),
              gstRate: '18',
              businessUnit: 'EMS',
              mpnRefs: refs,
              createdBy: session.user.id,
            })
            .returning({ id: appItem.id });
          itemId = created!.id;
        }

        await tx.insert(appStockMovement).values({
          orgId,
          itemId,
          qty: row.qty.toFixed(3),
          kind: 'purchase',
          unitCost: row.unitRate != null ? row.unitRate.toFixed(2) : null,
          refType: 'inventory_import',
          refId: importRef,
          note: attachmentPath ?? null,
          createdBy: session.user.id,
        });
        count++;
      }
      return count;
    });

    revalidatePath('/inventory');
    return { ok: true, itemsTouched };
  } catch (err) {
    logger.error('confirmInventoryImport failed', { error: err });
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to post import' };
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @rapidcircuitry/web typecheck`
Expected: PASS. (If `mpnRefs` inferred type vs `MpnRef[]` mismatches on the `refs !== ...` identity check, the code still compiles; the check is a cheap "did we add anything" guard.)

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/server/actions/inventory-import.ts
git commit -m "feat(inventory): confirmInventoryImport — group by normalized name, post purchase stock"
```

---

### Task 11: Install WebLLM + normalizer client

**Files:**
- Modify: `apps/web/package.json`
- Create: `apps/web/src/lib/normalize/webllm-normalizer.ts`

- [ ] **Step 1: Install the dependency**

Run: `pnpm --filter @rapidcircuitry/web add @mlc-ai/web-llm`
Expected: adds `@mlc-ai/web-llm` to `dependencies`.

- [ ] **Step 2: Write the normalizer client**

Create `apps/web/src/lib/normalize/webllm-normalizer.ts` (client-only; lazy dynamic import so it never runs during SSR):

```ts
'use client';

/**
 * In-browser canonicalizer backed by WebLLM (WebGPU). Loads a small instruct
 * model into the browser (cached after first download) and turns each raw
 * description into a canonical item name. Degrades gracefully: callers fall
 * back to the pre-cleaned description if WebGPU/model is unavailable.
 */

import { preCleanDescription } from './canonical';
import { buildNormalizationPrompt } from './prompt';

export const NORMALIZER_MODEL = 'Qwen2.5-7B-Instruct-q4f16_1-MLC';

export interface Normalizer {
  /** Canonicalize one description against the known names. Returns a short name. */
  normalize(description: string, existingNames: string[]): Promise<string>;
}

export function isWebGpuAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

/**
 * Create a normalizer. `onProgress` reports model-download progress (0..1 text).
 * Throws if WebGPU is unavailable — callers should catch and use the manual fallback.
 */
export async function createNormalizer(
  onProgress?: (text: string) => void,
): Promise<Normalizer> {
  if (!isWebGpuAvailable()) throw new Error('WebGPU not available in this browser');

  const webllm = await import('@mlc-ai/web-llm');
  const engine = await webllm.CreateMLCEngine(NORMALIZER_MODEL, {
    initProgressCallback: (r) => onProgress?.(r.text),
  });

  return {
    async normalize(description, existingNames) {
      const cleaned = preCleanDescription(description);
      const { system, user } = buildNormalizationPrompt(cleaned, existingNames);
      const reply = await engine.chat.completions.create({
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0,
        max_tokens: 24,
      });
      const out = reply.choices[0]?.message?.content?.trim() ?? '';
      // Model must return only the name; fall back to cleaned text if it returns empty.
      return out.split('\n')[0]?.trim() || cleaned;
    },
  };
}
```

- [ ] **Step 3: Typecheck**

Run: `pnpm --filter @rapidcircuitry/web typecheck`
Expected: PASS. If TS cannot find WebLLM types, confirm the package installed and exposes types (it ships its own `.d.ts`).

- [ ] **Step 4: Commit**

```bash
git add apps/web/package.json apps/web/src/lib/normalize/webllm-normalizer.ts ../../pnpm-lock.yaml
git commit -m "feat(normalize): add WebLLM in-browser normalizer client"
```

---

### Task 12: Inventory Import UI (upload → review → confirm) + Import button

**Files:**
- Create: `apps/web/src/app/(app)/inventory/import/page.tsx`
- Create: `apps/web/src/app/(app)/inventory/import/_InventoryImportClient.tsx`
- Modify: `apps/web/src/app/(app)/inventory/page.tsx`

- [ ] **Step 1: Add the server wrapper page**

Create `apps/web/src/app/(app)/inventory/import/page.tsx`:

```tsx
import { Button } from '@/components/ui/button';
import { requireRole } from '@/lib/auth';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { InventoryImportClient } from './_InventoryImportClient';

export const metadata = { title: 'Import inventory' };

const FULL_ROLES = ['ceo', 'engineer', 'accountant', 'pm', 'ca'] as const;

export default async function InventoryImportPage() {
  await requireRole([...FULL_ROLES]).catch(() => redirect('/inventory'));

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href="/inventory">
            <ChevronLeft className="size-4" />
            Back
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-semibold">Import Inventory</h1>
          <p className="text-sm text-muted-foreground">
            Upload an invoice PDF, review the suggested item names, then confirm to add stock.
          </p>
        </div>
      </div>

      <InventoryImportClient />
    </div>
  );
}
```

- [ ] **Step 2: Add the client flow**

Create `apps/web/src/app/(app)/inventory/import/_InventoryImportClient.tsx`:

```tsx
'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { confirmInventoryImport } from '@/server/actions/inventory-import';
import { createNormalizer, isWebGpuAvailable } from '@/lib/normalize/webllm-normalizer';
import { preCleanDescription } from '@/lib/normalize/canonical';
import { Loader2, Trash2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

interface ParsedRow {
  description: string;
  qty: number;
  unitRate?: number;
  hsnSac?: string;
  mpn?: string;
  manufacturer?: string;
}

interface ReviewRow extends ParsedRow {
  canonicalName: string;
  match: 'existing' | 'new';
}

type ImportResponse =
  | { ok: true; source: 'parser' | 'manual'; lines: ParsedRow[]; existingNames: string[]; attachmentPath: string }
  | { ok: false; error: string };

export function InventoryImportClient() {
  const router = useRouter();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [stage, setStage] = React.useState<'upload' | 'normalizing' | 'review'>('upload');
  const [progress, setProgress] = React.useState<string>('');
  const [rows, setRows] = React.useState<ReviewRow[]>([]);
  const [existingNames, setExistingNames] = React.useState<string[]>([]);
  const [existingKeys, setExistingKeys] = React.useState<Set<string>>(new Set());
  const [attachmentPath, setAttachmentPath] = React.useState<string>('');
  const [importRef] = React.useState(() => crypto.randomUUID());
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function recomputeMatch(name: string): 'existing' | 'new' {
    return existingKeys.has(name.trim().toLowerCase().replace(/\s+/g, ' ')) ? 'existing' : 'new';
  }

  async function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Please select a PDF file.');
      return;
    }
    setStage('normalizing');
    setProgress('Reading PDF…');

    let data: ImportResponse;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/inventory/import', { method: 'POST', body: fd });
      data = (await res.json()) as ImportResponse;
    } catch {
      setError('Upload failed. Please try again.');
      setStage('upload');
      return;
    }
    if (!data.ok) {
      setError(data.error);
      setStage('upload');
      return;
    }

    setExistingNames(data.existingNames);
    const keys = new Set(data.existingNames.map((n) => n.trim().toLowerCase().replace(/\s+/g, ' ')));
    setExistingKeys(keys);
    setAttachmentPath(data.attachmentPath);

    // Default suggestion = pre-cleaned description; upgrade with WebLLM if available.
    let suggestions = data.lines.map((l) => preCleanDescription(l.description));

    if (data.lines.length > 0 && isWebGpuAvailable()) {
      try {
        const normalizer = await createNormalizer((t) => setProgress(`Loading model… ${t}`));
        const out: string[] = [];
        for (let i = 0; i < data.lines.length; i++) {
          setProgress(`Normalizing ${i + 1} / ${data.lines.length}…`);
          out.push(await normalizer.normalize(data.lines[i]!.description, data.existingNames));
        }
        suggestions = out;
      } catch {
        toast.message('Local AI unavailable — using raw descriptions. Edit names as needed.');
      }
    } else if (data.lines.length > 0) {
      toast.message('This browser has no WebGPU — using raw descriptions. Edit names as needed.');
    }

    setRows(
      data.lines.map((l, i) => {
        const canonicalName = suggestions[i] ?? preCleanDescription(l.description);
        return {
          ...l,
          canonicalName,
          match: keys.has(canonicalName.trim().toLowerCase().replace(/\s+/g, ' ')) ? 'existing' : 'new',
        };
      }),
    );
    setStage('review');
  }

  function updateName(idx: number, name: string) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, canonicalName: name, match: recomputeMatch(name) } : r)));
  }
  function updateQty(idx: number, qty: string) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, qty: Number(qty) } : r)));
  }
  function removeRow(idx: number) {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  }
  function addRow() {
    setRows((prev) => [...prev, { description: '', qty: 1, canonicalName: '', match: 'new' }]);
  }

  async function handleConfirm() {
    setError(null);
    const clean = rows.filter((r) => r.canonicalName.trim() && Number(r.qty) > 0);
    if (clean.length === 0) {
      setError('Add at least one row with a name and quantity.');
      return;
    }
    setIsSaving(true);
    const result = await confirmInventoryImport({
      importRef,
      attachmentPath,
      rows: clean.map((r) => ({
        canonicalName: r.canonicalName.trim(),
        qty: Number(r.qty),
        unitRate: r.unitRate,
        hsnSac: r.hsnSac,
        mpn: r.mpn,
        manufacturer: r.manufacturer,
      })),
    });
    setIsSaving(false);
    if (!result.ok) {
      setError(result.error);
      toast.error(result.error);
      return;
    }
    toast.success(`Stock added for ${result.itemsTouched} item(s).`);
    router.push('/inventory');
    router.refresh();
  }

  if (stage === 'upload' || stage === 'normalizing') {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Upload invoice PDF</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleUpload} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf"
              disabled={stage === 'normalizing'}
              className="block text-sm text-muted-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-input file:bg-background file:text-sm file:font-medium file:cursor-pointer hover:file:bg-accent disabled:opacity-50"
            />
            <Button type="submit" variant="outline" disabled={stage === 'normalizing'} className="gap-2 shrink-0">
              {stage === 'normalizing' ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
              {stage === 'normalizing' ? 'Working…' : 'Upload'}
            </Button>
          </form>
          {stage === 'normalizing' && <p className="mt-3 text-sm text-muted-foreground">{progress}</p>}
          {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
          <p className="mt-3 text-xs text-muted-foreground">
            Supported vendors: Mouser, DigiKey, Evelta, Robu/Macfos. Names are refined locally in your
            browser; unrecognised invoices let you add rows manually.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base">Review &amp; confirm</CardTitle>
        <Button type="button" variant="outline" size="sm" onClick={addRow}>Add row</Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-2 py-2 font-medium">Original</th>
                <th className="px-2 py-2 font-medium">Canonical name</th>
                <th className="px-2 py-2 text-right font-medium">Qty</th>
                <th className="px-2 py-2 font-medium">Status</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: positional review rows
                <tr key={idx} className="border-b last:border-0 align-top">
                  <td className="px-2 py-2 max-w-[18rem] text-xs text-muted-foreground">{row.description || '—'}</td>
                  <td className="px-2 py-2">
                    <Input value={row.canonicalName} onChange={(e) => updateName(idx, e.target.value)} className="h-8" />
                  </td>
                  <td className="px-2 py-2 text-right">
                    <Input
                      type="number" min="0" step="0.001" value={String(row.qty)}
                      onChange={(e) => updateQty(idx, e.target.value)} className="h-8 w-24 text-right"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <span className={row.match === 'existing' ? 'text-emerald-600 dark:text-emerald-400 text-xs' : 'text-blue-600 dark:text-blue-400 text-xs'}>
                      {row.match === 'existing' ? 'matches existing ✓' : 'new item'}
                    </span>
                  </td>
                  <td className="px-2 py-2">
                    <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => removeRow(idx)} aria-label={`Remove row ${idx + 1}`}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" onClick={() => router.push('/inventory')} disabled={isSaving}>Cancel</Button>
          <Button type="button" onClick={handleConfirm} disabled={isSaving}>
            {isSaving ? 'Posting…' : 'Confirm & add stock'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
```

(The `Label` import is included for parity with the form components; if Biome flags it as unused, remove it.)

- [ ] **Step 3: Add the "Import" button on the Inventory page**

In `apps/web/src/app/(app)/inventory/page.tsx`, add the import (top) and a button in the header. Replace the header `<div className="flex items-center justify-between">…</div>` block (lines 35-42) with:

```tsx
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Inventory</h1>
          <p className="text-sm text-muted-foreground">
            Stock on hand — driven by inventory imports and manual adjustments.
          </p>
        </div>
        <Button asChild>
          <Link href="/inventory/import">
            <Upload className="size-4" />
            Import
          </Link>
        </Button>
      </div>
```

And add these imports at the top of the file:

```ts
import { Button } from '@/components/ui/button';
import { Upload } from 'lucide-react';
import Link from 'next/link';
```

- [ ] **Step 4: Typecheck, lint, and run the full unit suite**

Run: `pnpm --filter @rapidcircuitry/web typecheck`
Expected: PASS.

Run: `pnpm --filter @rapidcircuitry/web exec vitest run`
Expected: PASS (all existing parser/schema tests + the new normalize tests).

- [ ] **Step 5: Commit**

```bash
git add "apps/web/src/app/(app)/inventory"
git commit -m "feat(inventory): import flow — upload, in-browser normalize, review & confirm"
```

---

### Task 13: Manual end-to-end verification

**Files:** none (verification only)

- [ ] **Step 1: Start the app and verify the vendor-bill flow**

Run: `pnpm --filter @rapidcircuitry/web dev`
In a browser: open **Vendor Bills → New**. Confirm there is **no PDF parsing/import card** and **no item picker** on lines; the "Reference scan (optional)" card is present. Attach a PDF/image → see "Attached: …". Create a manual bill → confirm it saves and **no stock movement** appears in Inventory for it.

- [ ] **Step 2: Verify the inventory import + grouping (acceptance example)**

Open **Inventory → Import**. Upload a DigiKey or Mouser PDF on a desktop Chrome/Edge. Watch the model-load progress, then the review table. Edit two different-manufacturer 10k resistor rows so both read `Resistor 10k`, and a third reads `Resistor 30k`. Confirm. On **Inventory**, verify **Resistor 10k = 2** and **Resistor 30k = 1**. Open the `Resistor 10k` item and confirm both manufacturer part numbers are recorded in `mpn_refs`.

- [ ] **Step 3: Verify graceful fallback**

In a browser without WebGPU (or temporarily force the catch path), upload again — confirm the review table still populates with raw descriptions and you can edit + confirm without errors.

- [ ] **Step 4: Verify idempotency**

(Optional, DB check) Re-running confirm with the same `importRef` posts no duplicate stock. In normal UI use each import generates a fresh `importRef`, so this is covered by the server-side guard.

---

## Self-Review Notes

- **Spec coverage:** Data model (Task 3), vendor-bill decouple (Tasks 4–7), parse-only import route (Task 9), in-browser WebLLM normalization (Tasks 1–2, 11), review & confirm + grouping/stock (Tasks 10, 12), AI-fallback removal (Task 8), acceptance example (Task 13). All spec sections map to a task.
- **Type consistency:** `MpnRef`, `mergeMpnRefs`, `mergeRowsByCanonical`, `toNormalizedKey`, `slugifyCode`, `preCleanDescription`, `buildNormalizationPrompt`, `createNormalizer`, `confirmInventoryImport`, `inventoryImportConfirmSchema` are defined once and reused with matching signatures.
- **Migration apply path:** This repo hand-writes idempotent SQL and treats `schema.ts` as source of truth; Task 3 applies via `db:push` for dev and ships the `0008` SQL for SQL-based environments. Confirm with the team which path production uses before deploying.
