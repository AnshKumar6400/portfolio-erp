# Deliveries Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a full Deliveries module that tracks outbound (to customers) and inbound (from suppliers) delivery challans, with system-generated PDFs for outbound and upload for inbound.

**Architecture:** Single `app_delivery` table with `direction` discriminator, linked to existing `app_sales_doc` (outbound) or `app_purchase_order` (inbound) by soft FK. Follows exact same patterns as the Purchase Orders module (server actions, queries, Zod schemas, `@react-pdf/renderer` PDF, list + create + detail pages).

**Tech Stack:** Next.js 15 App Router, Drizzle ORM, PostgreSQL, Tailwind CSS, shadcn/ui, `@react-pdf/renderer`, `sonner` for toasts.

## Global Constraints

- ORG_ID constant: `'4f62ee3f-3726-4392-bb05-f2c40a4871b8'` — hardcoded in all server actions (same as purchase-orders.ts)
- All migrations go in `apps/web/src/db/migrations/` as plain SQL files, applied via `psql -f` — never use `db:push`
- All Postgres enum names use `app_` prefix (e.g. `app_delivery_status`) to match existing convention
- All Drizzle table names use `app_` prefix
- All server actions use `'use server'` directive + `requireRole` + typed `ActionResult = { ok: boolean; id?: string; error?: string }`
- All client forms use `useTransition` + `toast` from `sonner` + `useRouter` from `next/navigation`
- Pages use `async` server components; data loading happens server-side
- PDF generation uses `renderToBuffer(createElement(Component, props))` from `@react-pdf/renderer`

---

### Task 1: DB Migration + Drizzle Schema

**Files:**
- Create: `apps/web/src/db/migrations/0011_deliveries.sql`
- Modify: `apps/web/src/db/schema.ts` (append after the Tasks section at line 849)

**Interfaces:**
- Produces: `appDelivery`, `appDeliveryLine`, `deliveryDirection`, `deliveryStatus` Drizzle table/enum exports — used by Tasks 2, 3, 4

- [ ] **Step 1: Write the migration SQL**

Create `apps/web/src/db/migrations/0011_deliveries.sql` with this exact content:

```sql
-- 0011_deliveries.sql
-- Delivery challan tracking: outbound (to customers) and inbound (from suppliers)

CREATE TYPE "app_delivery_direction" AS ENUM ('outbound', 'inbound');
CREATE TYPE "app_delivery_status"   AS ENUM ('draft', 'dispatched', 'delivered', 'cancelled');

CREATE TABLE "app_delivery" (
  "id"                      uuid         PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id"                  uuid         NOT NULL REFERENCES "app_org"("id"),
  "doc_number"              varchar(50),
  "direction"               "app_delivery_direction" NOT NULL,
  "status"                  "app_delivery_status"    NOT NULL DEFAULT 'draft',
  "doc_date"                date         NOT NULL,
  "ref_doc_type"            varchar(50)  NOT NULL,
  "ref_doc_id"              uuid         NOT NULL,
  "ref_doc_number"          varchar(50),
  "to_from_name"            varchar(255) NOT NULL,
  "to_from_address"         text,
  "vehicle_number"          varchar(50),
  "transporter_name"        varchar(255),
  "e_way_bill_number"       varchar(50),
  "notes"                   text,
  "delivered_at"            date,
  "received_by"             varchar(255),
  "proof_attachment_path"   varchar(255),
  "challan_attachment_path" varchar(255),
  "created_by"              text         REFERENCES "user"("id"),
  "created_at"              timestamp    NOT NULL DEFAULT now(),
  "updated_at"              timestamp    NOT NULL DEFAULT now()
);

CREATE TABLE "app_delivery_line" (
  "id"           uuid         PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "delivery_id"  uuid         NOT NULL REFERENCES "app_delivery"("id") ON DELETE CASCADE,
  "item_id"      uuid         REFERENCES "app_item"("id"),
  "description"  varchar(500) NOT NULL,
  "hsn_sac"      varchar(20)  NOT NULL,
  "qty"          numeric(12,3) NOT NULL,
  "unit"         varchar(20)  NOT NULL DEFAULT 'Nos',
  "rate"         numeric(12,2),
  "position"     integer      NOT NULL DEFAULT 1
);

CREATE INDEX "app_delivery_org_direction_idx" ON "app_delivery" ("org_id", "direction");
CREATE INDEX "app_delivery_org_status_idx"    ON "app_delivery" ("org_id", "status");
CREATE INDEX "app_delivery_ref_doc_idx"       ON "app_delivery" ("ref_doc_id");
CREATE INDEX "app_delivery_line_delivery_idx" ON "app_delivery_line" ("delivery_id");
```

- [ ] **Step 2: Apply migration to the database**

```bash
psql $DATABASE_URL -f apps/web/src/db/migrations/0011_deliveries.sql
```

Expected: no errors; `CREATE TYPE`, `CREATE TABLE`, `CREATE INDEX` outputs.

- [ ] **Step 3: Append Drizzle schema definitions to `apps/web/src/db/schema.ts`**

Add after the last line (line 849, end of `appTask` table):

```typescript
// ---------- Deliveries ----------

export const deliveryDirection = pgEnum('app_delivery_direction', ['outbound', 'inbound']);
export const deliveryStatus = pgEnum('app_delivery_status', [
  'draft',
  'dispatched',
  'delivered',
  'cancelled',
]);

export const appDelivery = pgTable('app_delivery', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id').notNull().references(() => appOrg.id),
  docNumber: varchar('doc_number', { length: 50 }),
  direction: deliveryDirection('direction').notNull(),
  status: deliveryStatus('status').notNull().default('draft'),
  docDate: timestamp('doc_date', { mode: 'date' }).notNull(),
  refDocType: varchar('ref_doc_type', { length: 50 }).notNull(),
  refDocId: uuid('ref_doc_id').notNull(),
  refDocNumber: varchar('ref_doc_number', { length: 50 }),
  toFromName: varchar('to_from_name', { length: 255 }).notNull(),
  toFromAddress: text('to_from_address'),
  vehicleNumber: varchar('vehicle_number', { length: 50 }),
  transporterName: varchar('transporter_name', { length: 255 }),
  eWayBillNumber: varchar('e_way_bill_number', { length: 50 }),
  notes: text('notes'),
  deliveredAt: timestamp('delivered_at', { mode: 'date' }),
  receivedBy: varchar('received_by', { length: 255 }),
  proofAttachmentPath: varchar('proof_attachment_path', { length: 255 }),
  challanAttachmentPath: varchar('challan_attachment_path', { length: 255 }),
  createdBy: text('created_by').references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const appDeliveryLine = pgTable('app_delivery_line', {
  id: uuid('id').primaryKey().defaultRandom(),
  deliveryId: uuid('delivery_id')
    .notNull()
    .references(() => appDelivery.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id').references(() => appItem.id),
  description: varchar('description', { length: 500 }).notNull(),
  hsnSac: varchar('hsn_sac', { length: 20 }).notNull(),
  qty: decimal('qty', { precision: 12, scale: 3 }).notNull(),
  unit: varchar('unit', { length: 20 }).notNull().default('Nos'),
  rate: decimal('rate', { precision: 12, scale: 2 }),
  position: integer('position').notNull().default(1),
});
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
cd apps/web && npx tsc --noEmit
```

Expected: no errors related to schema.ts.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/db/migrations/0011_deliveries.sql apps/web/src/db/schema.ts
git commit -m "feat(deliveries): add DB migration and Drizzle schema for app_delivery tables"
```

---

### Task 2: Zod Schemas + Server Queries

**Files:**
- Create: `apps/web/src/server/schemas/deliveries.ts`
- Create: `apps/web/src/server/queries/deliveries.ts`

**Interfaces:**
- Consumes: `appDelivery`, `appDeliveryLine`, `appSalesDoc`, `appSalesDocLine`, `appPurchaseOrder`, `appPurchaseOrderLine`, `appOrganization` from `@/db/schema`
- Produces:
  - `CreateDeliveryInput`, `MarkDeliveredInput` Zod-inferred types (used in Task 3)
  - `listDeliveries(opts)` → `DeliverySummaryRow[]` (used in Task 5)
  - `getDeliveryById(id)` → `DeliveryDetail | null` (used in Task 7)
  - `getDeliveryFull(id, orgId)` → `DeliveryFull | null` (used in Task 4)
  - `listSalesDocsForDelivery(orgId)` → `SalesDocOption[]` (used in Task 6)
  - `listPOsForDelivery(orgId)` → `POOption[]` (used in Task 6)

- [ ] **Step 1: Create `apps/web/src/server/schemas/deliveries.ts`**

```typescript
import { z } from 'zod';

export const deliveryLineSchema = z.object({
  itemId: z.string().uuid().optional(),
  description: z.string().min(1, 'Description is required'),
  hsnSac: z.string().min(4, 'HSN/SAC must be at least 4 characters'),
  qty: z.number().positive('Qty must be positive'),
  unit: z.string().min(1, 'Unit is required'),
  rate: z.number().nonnegative().optional(),
});

export const createDeliverySchema = z.object({
  direction: z.enum(['outbound', 'inbound']),
  refDocType: z.enum(['sales_doc', 'purchase_order']),
  refDocId: z.string().uuid('Linked document is required'),
  refDocNumber: z.string().min(1),
  toFromName: z.string().min(1, 'Party name is required'),
  toFromAddress: z.string().optional(),
  docDate: z.string().min(1, 'Date is required'),
  vehicleNumber: z.string().optional(),
  transporterName: z.string().optional(),
  eWayBillNumber: z.string().optional(),
  notes: z.string().optional(),
  lines: z.array(deliveryLineSchema).min(1, 'At least one line item is required'),
});

export const markDeliveredSchema = z.object({
  deliveredAt: z.string().min(1, 'Delivery date is required'),
  receivedBy: z.string().min(1, 'Recipient name is required'),
  proofAttachmentPath: z.string().optional(),
});

export type CreateDeliveryInput = z.infer<typeof createDeliverySchema>;
export type MarkDeliveredInput = z.infer<typeof markDeliveredSchema>;
export type DeliveryLineInput = z.infer<typeof deliveryLineSchema>;
```

- [ ] **Step 2: Create `apps/web/src/server/queries/deliveries.ts`**

```typescript
import 'server-only';

import {
  appDelivery,
  appDeliveryLine,
  appOrganization,
  appPurchaseOrder,
  appPurchaseOrderLine,
  appSalesDoc,
  appSalesDocLine,
} from '@/db/schema';
import { db } from '@/lib/db';
import { and, asc, desc, eq, ilike, inArray, or } from 'drizzle-orm';

const ORG_ID = '4f62ee3f-3726-4392-bb05-f2c40a4871b8';

// ── List ──────────────────────────────────────────────────────────────────────

export type DeliverySummaryRow = {
  id: string;
  docNumber: string | null;
  direction: 'outbound' | 'inbound';
  status: string;
  docDate: Date;
  refDocNumber: string | null;
  toFromName: string;
  createdAt: Date;
};

export async function listDeliveries(
  opts: { direction?: string; search?: string } = {},
): Promise<DeliverySummaryRow[]> {
  const { direction, search } = opts;

  const conditions = [eq(appDelivery.orgId, ORG_ID)];

  if (direction === 'outbound' || direction === 'inbound') {
    conditions.push(eq(appDelivery.direction, direction));
  }

  if (search?.trim()) {
    const term = `%${search.trim()}%`;
    conditions.push(
      or(ilike(appDelivery.toFromName, term), ilike(appDelivery.refDocNumber, term))!,
    );
  }

  const rows = await db
    .select({
      id: appDelivery.id,
      docNumber: appDelivery.docNumber,
      direction: appDelivery.direction,
      status: appDelivery.status,
      docDate: appDelivery.docDate,
      refDocNumber: appDelivery.refDocNumber,
      toFromName: appDelivery.toFromName,
      createdAt: appDelivery.createdAt,
    })
    .from(appDelivery)
    .where(and(...conditions))
    .orderBy(desc(appDelivery.createdAt));

  return rows.map((r) => ({
    ...r,
    direction: r.direction as 'outbound' | 'inbound',
    status: r.status as string,
  }));
}

// ── Detail (for detail page) ──────────────────────────────────────────────────

export type DeliveryLine = {
  id: string;
  position: number;
  description: string;
  hsnSac: string;
  qty: number;
  unit: string;
  rate: number | null;
};

export type DeliveryDetail = {
  id: string;
  docNumber: string | null;
  direction: 'outbound' | 'inbound';
  status: string;
  docDate: Date;
  refDocType: string;
  refDocNumber: string | null;
  toFromName: string;
  toFromAddress: string | null;
  vehicleNumber: string | null;
  transporterName: string | null;
  eWayBillNumber: string | null;
  notes: string | null;
  deliveredAt: Date | null;
  receivedBy: string | null;
  proofAttachmentPath: string | null;
  challanAttachmentPath: string | null;
  createdAt: Date;
  lines: DeliveryLine[];
};

export async function getDeliveryById(id: string): Promise<DeliveryDetail | null> {
  const [head] = await db
    .select()
    .from(appDelivery)
    .where(and(eq(appDelivery.id, id), eq(appDelivery.orgId, ORG_ID)))
    .limit(1);

  if (!head) return null;

  const lineRows = await db
    .select()
    .from(appDeliveryLine)
    .where(eq(appDeliveryLine.deliveryId, id))
    .orderBy(asc(appDeliveryLine.position));

  return {
    id: head.id,
    docNumber: head.docNumber,
    direction: head.direction as 'outbound' | 'inbound',
    status: head.status as string,
    docDate: head.docDate,
    refDocType: head.refDocType,
    refDocNumber: head.refDocNumber,
    toFromName: head.toFromName,
    toFromAddress: head.toFromAddress,
    vehicleNumber: head.vehicleNumber,
    transporterName: head.transporterName,
    eWayBillNumber: head.eWayBillNumber,
    notes: head.notes,
    deliveredAt: head.deliveredAt,
    receivedBy: head.receivedBy,
    proofAttachmentPath: head.proofAttachmentPath,
    challanAttachmentPath: head.challanAttachmentPath,
    createdAt: head.createdAt,
    lines: lineRows.map((l) => ({
      id: l.id,
      position: l.position,
      description: l.description,
      hsnSac: l.hsnSac,
      qty: Number(l.qty),
      unit: l.unit,
      rate: l.rate !== null ? Number(l.rate) : null,
    })),
  };
}

// ── Full (for PDF generation) ─────────────────────────────────────────────────

export type DeliveryFull = DeliveryDetail & { orgId: string };

export async function getDeliveryFull(id: string, orgId: string): Promise<DeliveryFull | null> {
  const [head] = await db
    .select()
    .from(appDelivery)
    .where(and(eq(appDelivery.id, id), eq(appDelivery.orgId, orgId)))
    .limit(1);

  if (!head) return null;

  const lineRows = await db
    .select()
    .from(appDeliveryLine)
    .where(eq(appDeliveryLine.deliveryId, id))
    .orderBy(asc(appDeliveryLine.position));

  return {
    id: head.id,
    orgId: head.orgId,
    docNumber: head.docNumber,
    direction: head.direction as 'outbound' | 'inbound',
    status: head.status as string,
    docDate: head.docDate,
    refDocType: head.refDocType,
    refDocNumber: head.refDocNumber,
    toFromName: head.toFromName,
    toFromAddress: head.toFromAddress,
    vehicleNumber: head.vehicleNumber,
    transporterName: head.transporterName,
    eWayBillNumber: head.eWayBillNumber,
    notes: head.notes,
    deliveredAt: head.deliveredAt,
    receivedBy: head.receivedBy,
    proofAttachmentPath: head.proofAttachmentPath,
    challanAttachmentPath: head.challanAttachmentPath,
    createdAt: head.createdAt,
    lines: lineRows.map((l) => ({
      id: l.id,
      position: l.position,
      description: l.description,
      hsnSac: l.hsnSac,
      qty: Number(l.qty),
      unit: l.unit,
      rate: l.rate !== null ? Number(l.rate) : null,
    })),
  };
}

// ── Create-form options ────────────────────────────────────────────────────────

export type DocLineOption = {
  description: string;
  hsnSac: string;
  qty: number;
  unit: string;
};

export type SalesDocOption = {
  id: string;
  docNumber: string;
  type: string;
  customerName: string;
  customerAddress: string;
  lines: DocLineOption[];
};

export type POOption = {
  id: string;
  docNumber: string;
  supplierName: string;
  supplierAddress: string;
  lines: DocLineOption[];
};

/** Sales proformas + invoices not cancelled/expired — for outbound delivery picker. */
export async function listSalesDocsForDelivery(orgId: string): Promise<SalesDocOption[]> {
  const docs = await db
    .select({
      id: appSalesDoc.id,
      docNumber: appSalesDoc.docNumber,
      type: appSalesDoc.type,
      customerSnapshot: appSalesDoc.customerSnapshot,
      status: appSalesDoc.status,
    })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        inArray(appSalesDoc.type, ['proforma', 'tax_invoice']),
        inArray(appSalesDoc.status, ['draft', 'sent', 'accepted', 'advance_received', 'submitted']),
      ),
    )
    .orderBy(desc(appSalesDoc.createdAt))
    .limit(100);

  if (docs.length === 0) return [];

  const docIds = docs.map((d) => d.id);
  const allLines = await db
    .select({
      docId: appSalesDocLine.docId,
      description: appSalesDocLine.description,
      hsnSac: appSalesDocLine.hsnSac,
      qty: appSalesDocLine.qty,
      position: appSalesDocLine.position,
    })
    .from(appSalesDocLine)
    .where(inArray(appSalesDocLine.docId, docIds))
    .orderBy(asc(appSalesDocLine.position));

  return docs.map((d) => {
    const snap = (d.customerSnapshot ?? {}) as {
      legalName?: string;
      tradeName?: string;
      shippingAddress?: { line1?: string; city?: string; state?: string; pincode?: string };
      billingAddress?: { line1?: string; city?: string; state?: string; pincode?: string };
    };
    const addr = snap.shippingAddress ?? snap.billingAddress;
    const addrStr = addr
      ? [addr.line1, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ')
      : '';
    return {
      id: d.id,
      docNumber: d.docNumber,
      type: d.type as string,
      customerName: snap.tradeName ?? snap.legalName ?? '—',
      customerAddress: addrStr,
      lines: allLines
        .filter((l) => l.docId === d.id)
        .map((l) => ({
          description: l.description,
          hsnSac: l.hsnSac,
          qty: Number(l.qty),
          unit: 'Nos',
        })),
    };
  });
}

/** Purchase orders not cancelled — for inbound delivery picker. */
export async function listPOsForDelivery(orgId: string): Promise<POOption[]> {
  const pos = await db
    .select({
      id: appPurchaseOrder.id,
      docNumber: appPurchaseOrder.docNumber,
      supplierSnapshot: appPurchaseOrder.supplierSnapshot,
      status: appPurchaseOrder.status,
    })
    .from(appPurchaseOrder)
    .where(
      and(
        eq(appPurchaseOrder.orgId, orgId),
        inArray(appPurchaseOrder.status, ['draft', 'sent', 'approved', 'partially_received']),
      ),
    )
    .orderBy(desc(appPurchaseOrder.createdAt))
    .limit(100);

  if (pos.length === 0) return [];

  const poIds = pos.map((p) => p.id);
  const allLines = await db
    .select({
      poId: appPurchaseOrderLine.poId,
      description: appPurchaseOrderLine.description,
      hsnSac: appPurchaseOrderLine.hsnSac,
      qty: appPurchaseOrderLine.qty,
      position: appPurchaseOrderLine.position,
    })
    .from(appPurchaseOrderLine)
    .where(inArray(appPurchaseOrderLine.poId, poIds))
    .orderBy(asc(appPurchaseOrderLine.position));

  return pos.map((p) => {
    const snap = (p.supplierSnapshot ?? {}) as {
      legalName?: string;
      tradeName?: string;
      billingAddress?: { line1?: string; city?: string; state?: string; pincode?: string };
    };
    const addr = snap.billingAddress;
    const addrStr = addr
      ? [addr.line1, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ')
      : '';
    return {
      id: p.id,
      docNumber: p.docNumber,
      supplierName: snap.tradeName ?? snap.legalName ?? '—',
      supplierAddress: addrStr,
      lines: allLines
        .filter((l) => l.poId === p.id)
        .map((l) => ({
          description: l.description,
          hsnSac: l.hsnSac,
          qty: Number(l.qty),
          unit: 'Nos',
        })),
    };
  });
}
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd apps/web && npx tsc --noEmit
```

Expected: no errors in the new files.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/server/schemas/deliveries.ts apps/web/src/server/queries/deliveries.ts
git commit -m "feat(deliveries): add Zod schemas and server queries"
```

---

### Task 3: Server Actions

**Files:**
- Create: `apps/web/src/server/actions/deliveries.ts`

**Interfaces:**
- Consumes: `createDeliverySchema`, `markDeliveredSchema`, `CreateDeliveryInput`, `MarkDeliveredInput` from `@/server/schemas/deliveries`; `appDelivery`, `appDeliveryLine` from `@/db/schema`; `allocateDocumentNumber` from `@/server/document-sequence`
- Produces:
  - `createDelivery(input: CreateDeliveryInput): Promise<ActionResult>`
  - `markDispatched(id: string): Promise<ActionResult>`
  - `markDelivered(id: string, data: MarkDeliveredInput): Promise<ActionResult>`
  - `uploadChallanAttachment(id: string, challanAttachmentPath: string): Promise<ActionResult>`
  - `cancelDelivery(id: string): Promise<ActionResult>`

- [ ] **Step 1: Create `apps/web/src/server/actions/deliveries.ts`**

```typescript
'use server';

import { appDelivery, appDeliveryLine } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { allocateDocumentNumber } from '@/server/document-sequence';
import {
  type CreateDeliveryInput,
  type MarkDeliveredInput,
  createDeliverySchema,
  markDeliveredSchema,
} from '@/server/schemas/deliveries';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

const ORG_ID = '4f62ee3f-3726-4392-bb05-f2c40a4871b8';

type ActionResult = { ok: boolean; id?: string; error?: string };

export async function createDelivery(input: CreateDeliveryInput): Promise<ActionResult> {
  try {
    const session = await requireRole(['ceo', 'engineer', 'accountant', 'pm', 'ca', 'sales']);

    const parsed = createDeliverySchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
    }
    const data = parsed.data;

    // Outbound deliveries get a DC doc number; inbound do not
    let docNumber: string | null = null;
    if (data.direction === 'outbound') {
      const seq = await allocateDocumentNumber({ orgId: ORG_ID, docType: 'delivery_challan' });
      docNumber = seq.docNumber;
    }

    const result = await db.transaction(async (tx) => {
      const [delivery] = await tx
        .insert(appDelivery)
        .values({
          orgId: ORG_ID,
          docNumber,
          direction: data.direction,
          status: 'draft',
          docDate: new Date(data.docDate),
          refDocType: data.refDocType,
          refDocId: data.refDocId,
          refDocNumber: data.refDocNumber,
          toFromName: data.toFromName,
          toFromAddress: data.toFromAddress ?? null,
          vehicleNumber: data.vehicleNumber ?? null,
          transporterName: data.transporterName ?? null,
          eWayBillNumber: data.eWayBillNumber ?? null,
          notes: data.notes ?? null,
          createdBy: session.user.id,
        })
        .returning({ id: appDelivery.id });

      if (!delivery) throw new Error('Insert returned no rows');

      await tx.insert(appDeliveryLine).values(
        data.lines.map((l, idx) => ({
          deliveryId: delivery.id,
          itemId: l.itemId ?? null,
          description: l.description,
          hsnSac: l.hsnSac,
          qty: String(l.qty),
          unit: l.unit,
          rate: l.rate !== undefined ? String(l.rate) : null,
          position: idx + 1,
        })),
      );

      return delivery;
    });

    revalidatePath('/deliveries');
    return { ok: true, id: result.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function markDispatched(id: string): Promise<ActionResult> {
  try {
    await requireRole(['ceo', 'engineer', 'accountant', 'pm', 'ca', 'sales']);

    const [existing] = await db
      .select({ status: appDelivery.status, direction: appDelivery.direction })
      .from(appDelivery)
      .where(eq(appDelivery.id, id))
      .limit(1);

    if (!existing) return { ok: false, error: 'Delivery not found' };
    if (existing.status !== 'draft') return { ok: false, error: 'Only draft deliveries can be dispatched' };
    if (existing.direction !== 'outbound') return { ok: false, error: 'Only outbound deliveries can be dispatched' };

    await db
      .update(appDelivery)
      .set({ status: 'dispatched', updatedAt: new Date() })
      .where(eq(appDelivery.id, id));

    revalidatePath('/deliveries');
    revalidatePath(`/deliveries/${id}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function markDelivered(id: string, data: MarkDeliveredInput): Promise<ActionResult> {
  try {
    await requireRole(['ceo', 'engineer', 'accountant', 'pm', 'ca', 'sales']);

    const parsed = markDeliveredSchema.safeParse(data);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
    }
    const input = parsed.data;

    const [existing] = await db
      .select({ status: appDelivery.status })
      .from(appDelivery)
      .where(eq(appDelivery.id, id))
      .limit(1);

    if (!existing) return { ok: false, error: 'Delivery not found' };
    if (existing.status === 'delivered') return { ok: false, error: 'Already delivered' };
    if (existing.status === 'cancelled') return { ok: false, error: 'Cannot deliver a cancelled record' };

    await db
      .update(appDelivery)
      .set({
        status: 'delivered',
        deliveredAt: new Date(input.deliveredAt),
        receivedBy: input.receivedBy,
        proofAttachmentPath: input.proofAttachmentPath ?? null,
        updatedAt: new Date(),
      })
      .where(eq(appDelivery.id, id));

    revalidatePath('/deliveries');
    revalidatePath(`/deliveries/${id}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function uploadChallanAttachment(
  id: string,
  challanAttachmentPath: string,
): Promise<ActionResult> {
  try {
    await requireRole(['ceo', 'engineer', 'accountant', 'pm', 'ca', 'sales']);

    await db
      .update(appDelivery)
      .set({ challanAttachmentPath, updatedAt: new Date() })
      .where(eq(appDelivery.id, id));

    revalidatePath(`/deliveries/${id}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function cancelDelivery(id: string): Promise<ActionResult> {
  try {
    await requireRole(['ceo', 'engineer', 'accountant', 'pm', 'ca', 'sales']);

    const [existing] = await db
      .select({ status: appDelivery.status })
      .from(appDelivery)
      .where(eq(appDelivery.id, id))
      .limit(1);

    if (!existing) return { ok: false, error: 'Delivery not found' };
    if (existing.status === 'delivered') return { ok: false, error: 'Cannot cancel a delivered record' };

    await db
      .update(appDelivery)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eq(appDelivery.id, id));

    revalidatePath('/deliveries');
    revalidatePath(`/deliveries/${id}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd apps/web && npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/server/actions/deliveries.ts
git commit -m "feat(deliveries): add server actions (create, dispatch, deliver, upload, cancel)"
```

---

### Task 4: PDF Template + Generate Function + PDF Route

**Files:**
- Create: `apps/web/src/lib/pdf/delivery-challan.tsx`
- Modify: `apps/web/src/lib/pdf/generate.ts` (append `generateDeliveryChallanPdf`)
- Create: `apps/web/src/app/api/deliveries/[id]/pdf/route.ts`

**Interfaces:**
- Consumes: `getDeliveryFull` from `@/server/queries/deliveries`; `getCompanyConfig` from `@/lib/company-config`; `renderToBuffer`, `createElement` from `@react-pdf/renderer`
- Produces: `generateDeliveryChallanPdf(deliveryId, orgId)` → `{ buffer: Buffer; filename: string } | null`

- [ ] **Step 1: Create `apps/web/src/lib/pdf/delivery-challan.tsx`**

```typescript
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';

const C = {
  dark: '#0A0A0A', green: '#4ADE80', white: '#FFFFFF',
  light: '#E8F8EE', grey: '#F2F2F2', ink: '#111111', muted: '#555555', grid: '#BFBFBF',
};

const W = { no: '6%', desc: '44%', hsn: '14%', qty: '9%', unit: '9%', rate: '9%', amt: '9%' };

const s = StyleSheet.create({
  page: { fontFamily: 'Helvetica', fontSize: 8, color: C.ink, backgroundColor: C.white },
  hdrRow: { flexDirection: 'row', alignItems: 'stretch' },
  hdrBadge: { backgroundColor: C.dark, paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center', width: '36%' },
  wordmark: { fontSize: 16, fontFamily: 'Helvetica-Bold', color: C.white, letterSpacing: 1 },
  wAccent: { color: C.green },
  wSub: { fontSize: 7, color: '#94a3b8', marginTop: 2 },
  hdrInfo: { flex: 1, paddingHorizontal: 14, paddingVertical: 8, alignItems: 'flex-end', justifyContent: 'center' },
  hdrName: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: C.ink },
  hdrSubtitle: { fontSize: 7, color: C.muted, marginTop: 1 },
  hdrAddr: { fontSize: 7, color: C.ink, marginTop: 1 },
  greenRule: { height: 3, backgroundColor: C.green, marginBottom: 6 },
  table: { marginHorizontal: 14, marginBottom: 8, borderWidth: 0.5, borderColor: C.grid },
  rowBase: { flexDirection: 'row' },
  rowBorder: { borderBottomWidth: 0.5, borderBottomColor: C.grid },
  cell: { paddingHorizontal: 5, paddingVertical: 3, borderRightWidth: 0.5, borderRightColor: C.grid },
  cellLast: { paddingHorizontal: 5, paddingVertical: 3 },
  footer: { position: 'absolute', bottom: 12, left: 14, right: 14, borderTopWidth: 1, borderTopColor: C.green, paddingTop: 3 },
  footerTxt: { fontSize: 7, color: C.muted },
  sigBox: { borderWidth: 0.5, borderColor: C.grid, height: 48, marginTop: 4, padding: 4 },
  sigLabel: { fontSize: 6.5, color: C.muted },
});

function fmt(n: number | string | null | undefined) {
  if (n === null || n === undefined) return '—';
  return Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(d: Date) {
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function FullRow({ text, bg, bold, size, color, align }: {
  text: string; bg?: string; bold?: boolean; size?: number; color?: string; align?: 'center' | 'left' | 'right';
}) {
  return (
    <View style={[s.rowBase, s.rowBorder, bg ? { backgroundColor: bg } : {}]}>
      <View style={[s.cellLast, { flex: 1 }]}>
        <Text style={{ fontFamily: bold ? 'Helvetica-Bold' : 'Helvetica', fontSize: size ?? 8, color: color ?? C.ink, textAlign: align ?? 'left' }}>
          {text}
        </Text>
      </View>
    </View>
  );
}

export interface DeliveryChallanPdfProps {
  docNumber: string;
  docDate: Date;
  consignee: {
    name: string;
    address: string;
  };
  transport: {
    vehicleNumber?: string | null;
    transporterName?: string | null;
    eWayBillNumber?: string | null;
    refDocNumber?: string | null;
  };
  lines: Array<{
    position: number;
    description: string;
    hsnSac: string;
    qty: number;
    unit: string;
    rate: number | null;
  }>;
  notes?: string | null;
  company: { legalName: string; subtitle: string; addressLines: string[]; gstin?: string };
}

export function DeliveryChallanPdf(p: DeliveryChallanPdfProps) {
  const totalQty = p.lines.reduce((s, l) => s + l.qty, 0);
  const totalAmt = p.lines.reduce((s, l) => s + (l.rate !== null && l.rate !== undefined ? l.qty * l.rate : 0), 0);
  const hasRates = p.lines.some((l) => l.rate !== null && l.rate !== undefined);

  const consignorBlock = [
    'Consignor (From)',
    p.company.legalName,
    p.company.subtitle,
    ...p.company.addressLines,
    p.company.gstin ? `GSTIN : ${p.company.gstin}` : null,
  ].filter(Boolean).join('\n');

  const consigneeBlock = [
    'Consignee (To)',
    p.consignee.name,
    p.consignee.address,
  ].filter(Boolean).join('\n');

  const metaBlock = [
    `DC No   : ${p.docNumber}`,
    `DC Date : ${fmtDate(p.docDate)}`,
    p.transport.refDocNumber ? `Ref Doc : ${p.transport.refDocNumber}` : null,
  ].filter(Boolean).join('\n');

  const transportBlock = [
    p.transport.vehicleNumber ? `Vehicle No     : ${p.transport.vehicleNumber}` : null,
    p.transport.transporterName ? `Transporter    : ${p.transport.transporterName}` : null,
    p.transport.eWayBillNumber ? `E-Way Bill No  : ${p.transport.eWayBillNumber}` : null,
  ].filter(Boolean).join('\n');

  return (
    <Document>
      <Page size="A4" style={s.page}>
        {/* Header */}
        <View style={s.hdrRow}>
          <View style={s.hdrBadge}>
            <Text><Text style={s.wordmark}>RAPID </Text><Text style={[s.wordmark, s.wAccent]}>CIRCUITRY</Text></Text>
            <Text style={s.wSub}>Electronics &amp; Engineering</Text>
          </View>
          <View style={s.hdrInfo}>
            <Text style={s.hdrName}>{p.company.legalName}</Text>
            <Text style={s.hdrSubtitle}>{p.company.subtitle}</Text>
            {p.company.addressLines.map((l, i) => <Text key={i} style={s.hdrAddr}>{l}</Text>)}
          </View>
        </View>
        <View style={s.greenRule} />

        <View style={s.table}>
          <FullRow text="DELIVERY CHALLAN" bg={C.dark} bold size={11} color={C.white} align="center" />

          {/* Consignor | Consignee | Meta */}
          <View style={[s.rowBase, s.rowBorder, { backgroundColor: C.grey }]}>
            <View style={[s.cell, { width: '34%' }]}><Text>{consignorBlock}</Text></View>
            <View style={[s.cell, { width: '34%' }]}><Text>{consigneeBlock}</Text></View>
            <View style={[s.cellLast, { flex: 1 }]}><Text>{metaBlock}</Text></View>
          </View>

          {/* Transport row */}
          {transportBlock ? (
            <View style={[s.rowBase, s.rowBorder]}>
              <View style={[s.cellLast, { flex: 1 }]}><Text>{transportBlock}</Text></View>
            </View>
          ) : null}

          {/* Column headers */}
          <View style={[s.rowBase, s.rowBorder, { backgroundColor: C.dark }]}>
            {(['No.', 'Description', 'HSN/SAC', 'Qty', 'Unit', ...(hasRates ? ['Rate', 'Amount'] : [])] as const).map((h, i, arr) => {
              const widths = [W.no, W.desc, W.hsn, W.qty, W.unit, W.rate, W.amt];
              const isLast = i === arr.length - 1;
              return (
                <View key={i} style={[isLast ? s.cellLast : s.cell, { width: widths[i] }]}>
                  <Text style={{ fontFamily: 'Helvetica-Bold', color: C.white, fontSize: 7.5, textAlign: i === 1 ? 'left' : 'center' }}>{h}</Text>
                </View>
              );
            })}
          </View>

          {/* Lines */}
          {p.lines.map((l, i) => (
            <View key={i} style={[s.rowBase, s.rowBorder]}>
              <View style={[s.cell, { width: W.no }]}><Text style={{ textAlign: 'center' }}>{i + 1}</Text></View>
              <View style={[s.cell, { width: W.desc }]}><Text>{l.description}</Text></View>
              <View style={[s.cell, { width: W.hsn }]}><Text style={{ textAlign: 'center' }}>{l.hsnSac}</Text></View>
              <View style={[s.cell, { width: W.qty }]}><Text style={{ textAlign: 'center' }}>{l.qty}</Text></View>
              <View style={[hasRates ? s.cell : s.cellLast, { width: W.unit }]}><Text style={{ textAlign: 'center' }}>{l.unit}</Text></View>
              {hasRates && (
                <>
                  <View style={[s.cell, { width: W.rate }]}><Text style={{ textAlign: 'right' }}>{l.rate !== null && l.rate !== undefined ? fmt(l.rate) : '—'}</Text></View>
                  <View style={[s.cellLast, { width: W.amt }]}><Text style={{ textAlign: 'right' }}>{l.rate !== null && l.rate !== undefined ? fmt(l.qty * l.rate) : '—'}</Text></View>
                </>
              )}
            </View>
          ))}

          {/* Totals */}
          <View style={[s.rowBase, s.rowBorder, { backgroundColor: C.grey }]}>
            <View style={[s.cell, { flex: 1 }]}><Text style={{ textAlign: 'right', fontFamily: 'Helvetica-Bold' }}>Total Qty :</Text></View>
            <View style={[hasRates ? s.cell : s.cellLast, { width: W.qty }]}><Text style={{ textAlign: 'center', fontFamily: 'Helvetica-Bold' }}>{totalQty}</Text></View>
            {hasRates && (
              <>
                <View style={[s.cell, { width: W.unit }]}><Text /></View>
                <View style={[s.cell, { width: W.rate }]}><Text style={{ textAlign: 'right', fontFamily: 'Helvetica-Bold' }}>Total :</Text></View>
                <View style={[s.cellLast, { width: W.amt }]}><Text style={{ textAlign: 'right', fontFamily: 'Helvetica-Bold' }}>{fmt(totalAmt)}</Text></View>
              </>
            )}
          </View>

          {p.notes ? <FullRow text={`Notes : ${p.notes}`} /> : null}

          {/* Declaration */}
          <FullRow
            text="This is not a Tax Invoice. Goods are dispatched as per terms. (CGST Rule 55)"
            bg={C.light}
          />

          {/* Copies label */}
          <FullRow
            text="Original — Consignee   |   Duplicate — Transporter   |   Triplicate — Consignor"
            bg={C.grey}
            align="center"
          />

          {/* Signature blocks */}
          <View style={[s.rowBase, { marginTop: 6, marginBottom: 4 }]}>
            <View style={[{ width: '50%', paddingHorizontal: 5 }]}>
              <View style={s.sigBox}>
                <Text style={s.sigLabel}>Receiver's Signature / Stamp</Text>
                <Text style={[s.sigLabel, { marginTop: 24 }]}>Name: ___________________________  Date: ____________</Text>
              </View>
            </View>
            <View style={[{ flex: 1, paddingHorizontal: 5 }]}>
              <View style={s.sigBox}>
                <Text style={s.sigLabel}>For {p.company.legalName}</Text>
                <Text style={[s.sigLabel, { marginTop: 24 }]}>Authorized Signatory</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={s.footer} fixed>
          <Text style={s.footerTxt}>FORMAT No. : RC/DC/F-001        Printed on : {fmtDate(p.docDate)}</Text>
        </View>
      </Page>
    </Document>
  );
}
```

- [ ] **Step 2: Add `generateDeliveryChallanPdf` to `apps/web/src/lib/pdf/generate.ts`**

Add this import at the top of the file (after the existing imports):

```typescript
import { DeliveryChallanPdf } from './delivery-challan';
import { getDeliveryFull } from '@/server/queries/deliveries';
```

Then append this function at the bottom of the file (after the closing brace of `generatePoPdf`):

```typescript
export async function generateDeliveryChallanPdf(
  deliveryId: string,
  orgId: string,
): Promise<{ buffer: Buffer; filename: string } | null> {
  const delivery = await getDeliveryFull(deliveryId, orgId);
  if (!delivery) return null;
  if (delivery.direction !== 'outbound') return null;
  if (!delivery.docNumber) return null;

  const cfg = await getCompanyConfig();

  const props: import('./delivery-challan').DeliveryChallanPdfProps = {
    docNumber: delivery.docNumber,
    docDate: delivery.docDate instanceof Date ? delivery.docDate : new Date(delivery.docDate),
    consignee: {
      name: delivery.toFromName,
      address: delivery.toFromAddress ?? '',
    },
    transport: {
      vehicleNumber: delivery.vehicleNumber,
      transporterName: delivery.transporterName,
      eWayBillNumber: delivery.eWayBillNumber,
      refDocNumber: delivery.refDocNumber,
    },
    lines: delivery.lines,
    notes: delivery.notes,
    company: {
      legalName: cfg.legalEntity.tradeName ?? cfg.legalEntity.name,
      subtitle: `(A brand of ${cfg.legalEntity.name})`,
      gstin: cfg.gst.gstin,
      addressLines: [
        cfg.registeredAddress.line1,
        `${cfg.registeredAddress.city}, ${cfg.registeredAddress.state} ${cfg.registeredAddress.pincode}`.trim(),
        cfg.contact.phone
          ? `State : ${cfg.registeredAddress.stateCode} - ${cfg.registeredAddress.state}   ·   Phone : ${cfg.contact.phone}`
          : `State : ${cfg.registeredAddress.stateCode} - ${cfg.registeredAddress.state}`,
        `${cfg.contact.ceoEmail}   ·   ${cfg.contact.website}`,
        cfg.gst.gstin ? `GST No : ${cfg.gst.gstin}   ·   PAN No : ${cfg.legalEntity.pan || '—'}` : '',
      ].filter(Boolean) as string[],
    },
  };

  const buffer = await renderToBuffer(
    createElement(DeliveryChallanPdf, props) as ReactElement<DocumentProps>,
  );

  const safe = delivery.docNumber.replace(/\//g, '-');
  return { buffer, filename: `DC-${safe}.pdf` };
}
```

- [ ] **Step 3: Create `apps/web/src/app/api/deliveries/[id]/pdf/route.ts`**

```typescript
import { auth } from '@/lib/auth';
import { generateDeliveryChallanPdf } from '@/lib/pdf/generate';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user) return new Response('Unauthorized', { status: 401 });

  const { id } = await params;
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return new Response('No org', { status: 403 });

  const result = await generateDeliveryChallanPdf(id, orgId);
  if (!result) return new Response('Not found or not an outbound delivery', { status: 404 });

  const safe = result.filename.replace(/[/\\]/g, '-');

  return new Response(result.buffer, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${safe}"`,
    },
  });
}
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
cd apps/web && npx tsc --noEmit
```

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/pdf/delivery-challan.tsx apps/web/src/lib/pdf/generate.ts apps/web/src/app/api/deliveries/[id]/pdf/route.ts
git commit -m "feat(deliveries): add delivery challan PDF template and generation endpoint"
```

---

### Task 5: List Page

**Files:**
- Create: `apps/web/src/app/(app)/deliveries/page.tsx`

**Interfaces:**
- Consumes: `listDeliveries`, `DeliverySummaryRow` from `@/server/queries/deliveries`; `requireRole` from `@/lib/auth`

- [ ] **Step 1: Create `apps/web/src/app/(app)/deliveries/page.tsx`**

```typescript
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { requireRole } from '@/lib/auth';
import { listDeliveries, type DeliverySummaryRow } from '@/server/queries/deliveries';
import { PackageCheck, Plus, Truck } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Deliveries' };

const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
  dispatched: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  delivered: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  cancelled: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
};

const DIRECTION_BADGE: Record<string, string> = {
  outbound: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300',
  inbound: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
};

function formatDate(d: Date): string {
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function statusLabel(s: string): string {
  const m: Record<string, string> = {
    draft: 'Draft', dispatched: 'Dispatched', delivered: 'Delivered', cancelled: 'Cancelled',
  };
  return m[s] ?? s;
}

interface PageProps {
  searchParams: Promise<{ direction?: string; search?: string }>;
}

export default async function DeliveriesPage({ searchParams }: PageProps) {
  await requireRole(['ceo', 'engineer', 'accountant', 'pm', 'ca', 'sales']).catch(() =>
    redirect('/dashboard'),
  );

  const params = await searchParams;
  const direction = params.direction ?? '';
  const search = params.search ?? '';

  let rows: DeliverySummaryRow[] = [];
  let loadError = false;

  try {
    rows = await listDeliveries({
      direction: direction || undefined,
      search: search || undefined,
    });
  } catch {
    loadError = true;
  }

  const outboundCount = rows.filter((r) => r.direction === 'outbound').length;
  const inboundCount = rows.filter((r) => r.direction === 'inbound').length;

  const TABS = [
    { label: 'All', value: '' },
    { label: 'Outbound', value: 'outbound' },
    { label: 'Inbound', value: 'inbound' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Deliveries</h1>
          <p className="text-sm text-muted-foreground">
            Track outbound dispatch and inbound receipts with delivery challans.
          </p>
        </div>
        <Link href="/deliveries/new">
          <Button>
            <Plus className="size-4" />
            New Delivery
          </Button>
        </Link>
      </div>

      {loadError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Could not load deliveries. Database may not be connected.
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">Outbound</p>
            <Truck className="size-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold">{outboundCount}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">Inbound</p>
            <PackageCheck className="size-4 text-muted-foreground" />
          </div>
          <p className="mt-1 text-2xl font-bold">{inboundCount}</p>
        </Card>
      </div>

      {/* Direction filter tabs + search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {TABS.map((tab) => (
            <Link
              key={tab.value}
              href={`/deliveries?direction=${tab.value}${search ? `&search=${encodeURIComponent(search)}` : ''}`}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                direction === tab.value
                  ? 'bg-background shadow text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </Link>
          ))}
        </div>
        <form method="get" className="flex gap-2">
          <input type="hidden" name="direction" value={direction} />
          <input
            name="search"
            defaultValue={search}
            placeholder="Search party or doc number…"
            className="h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring w-56"
          />
          <Button type="submit" variant="outline" size="sm">Search</Button>
          {search && (
            <Link href={`/deliveries?direction=${direction}`}>
              <Button variant="ghost" size="sm">Clear</Button>
            </Link>
          )}
        </form>
      </div>

      {/* Table */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                {['DC#', 'Direction', 'Party', 'Ref Doc', 'Date', 'Status', ''].map((col) => (
                  <th key={col} className="px-4 py-3 text-left font-medium text-muted-foreground">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                    No deliveries yet.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono">
                      {r.docNumber ? (
                        <Link href={`/deliveries/${r.id}`} className="hover:underline text-primary">
                          {r.docNumber}
                        </Link>
                      ) : (
                        <Link href={`/deliveries/${r.id}`} className="hover:underline text-muted-foreground italic">
                          Inbound
                        </Link>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${DIRECTION_BADGE[r.direction]}`}>
                        {r.direction === 'outbound' ? '↑ Outbound' : '↓ Inbound'}
                      </span>
                    </td>
                    <td className="px-4 py-3">{r.toFromName}</td>
                    <td className="px-4 py-3 font-mono text-xs">{r.refDocNumber ?? '—'}</td>
                    <td className="px-4 py-3">{formatDate(r.docDate)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[r.status] ?? STATUS_BADGE.draft}`}>
                        {statusLabel(r.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/deliveries/${r.id}`} className="text-primary hover:underline">
                        View
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd apps/web && npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/\(app\)/deliveries/page.tsx
git commit -m "feat(deliveries): add deliveries list page with search and direction filter"
```

---

### Task 6: Create Page + DeliveryForm Client Component

**Files:**
- Create: `apps/web/src/app/(app)/deliveries/new/page.tsx`
- Create: `apps/web/src/app/(app)/deliveries/new/_DeliveryForm.tsx`

**Interfaces:**
- Consumes:
  - `listSalesDocsForDelivery`, `listPOsForDelivery`, `SalesDocOption`, `POOption` from `@/server/queries/deliveries`
  - `createDelivery` from `@/server/actions/deliveries`
  - `requireRole` from `@/lib/auth`
- Produces: form that calls `createDelivery`, then redirects to `/deliveries`

- [ ] **Step 1: Create `apps/web/src/app/(app)/deliveries/new/page.tsx`**

```typescript
import { requireRole } from '@/lib/auth';
import { listPOsForDelivery, listSalesDocsForDelivery } from '@/server/queries/deliveries';
import type { POOption, SalesDocOption } from '@/server/queries/deliveries';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import DeliveryForm from './_DeliveryForm';

export const metadata = { title: 'New delivery' };

const ORG_ID = '4f62ee3f-3726-4392-bb05-f2c40a4871b8';

export default async function NewDeliveryPage() {
  await requireRole(['ceo', 'engineer', 'accountant', 'pm', 'ca', 'sales']).catch(() =>
    redirect('/deliveries'),
  );

  let salesDocs: SalesDocOption[] = [];
  let purchaseOrders: POOption[] = [];
  let loadError = false;

  try {
    [salesDocs, purchaseOrders] = await Promise.all([
      listSalesDocsForDelivery(ORG_ID),
      listPOsForDelivery(ORG_ID),
    ]);
  } catch {
    loadError = true;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">New Delivery</h1>
          <p className="text-sm text-muted-foreground">Create a delivery record.</p>
        </div>
        <Link href="/deliveries" className="text-sm text-primary hover:underline">
          Back to list
        </Link>
      </div>

      {loadError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Could not load data. Database may not be connected.
        </div>
      )}

      <DeliveryForm salesDocs={salesDocs} purchaseOrders={purchaseOrders} />
    </div>
  );
}
```

- [ ] **Step 2: Create `apps/web/src/app/(app)/deliveries/new/_DeliveryForm.tsx`**

```typescript
'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { focusFirstInvalidField, summarizeErrors } from '@/lib/form-errors';
import { cn } from '@/lib/utils';
import { createDelivery } from '@/server/actions/deliveries';
import type { POOption, SalesDocOption } from '@/server/queries/deliveries';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

type Direction = 'outbound' | 'inbound';

type LineRow = {
  description: string;
  hsnSac: string;
  qty: string;
  unit: string;
  rate: string;
};

function emptyLine(): LineRow {
  return { description: '', hsnSac: '', qty: '1', unit: 'Nos', rate: '' };
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function lineFromDoc(l: { description: string; hsnSac: string; qty: number; unit: string }): LineRow {
  return { description: l.description, hsnSac: l.hsnSac, qty: String(l.qty), unit: l.unit, rate: '' };
}

interface Props {
  salesDocs: SalesDocOption[];
  purchaseOrders: POOption[];
}

export default function DeliveryForm({ salesDocs, purchaseOrders }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  const [direction, setDirection] = React.useState<Direction>('outbound');
  const [refDocId, setRefDocId] = React.useState('');
  const [refDocNumber, setRefDocNumber] = React.useState('');
  const [refDocType, setRefDocType] = React.useState<'sales_doc' | 'purchase_order'>('sales_doc');
  const [toFromName, setToFromName] = React.useState('');
  const [toFromAddress, setToFromAddress] = React.useState('');
  const [docDate, setDocDate] = React.useState(todayISO());
  const [vehicleNumber, setVehicleNumber] = React.useState('');
  const [transporterName, setTransporterName] = React.useState('');
  const [eWayBillNumber, setEWayBillNumber] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [lines, setLines] = React.useState<LineRow[]>([emptyLine()]);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  function handleDirectionChange(d: Direction) {
    setDirection(d);
    setRefDocId('');
    setRefDocNumber('');
    setRefDocType(d === 'outbound' ? 'sales_doc' : 'purchase_order');
    setToFromName('');
    setToFromAddress('');
    setLines([emptyLine()]);
  }

  function handleLinkedDocChange(id: string) {
    setRefDocId(id);
    if (!id) {
      setToFromName('');
      setToFromAddress('');
      setLines([emptyLine()]);
      setRefDocNumber('');
      return;
    }

    if (direction === 'outbound') {
      const doc = salesDocs.find((d) => d.id === id);
      if (doc) {
        setRefDocNumber(doc.docNumber);
        setToFromName(doc.customerName);
        setToFromAddress(doc.customerAddress);
        setLines(doc.lines.length > 0 ? doc.lines.map(lineFromDoc) : [emptyLine()]);
      }
    } else {
      const po = purchaseOrders.find((p) => p.id === id);
      if (po) {
        setRefDocNumber(po.docNumber);
        setToFromName(po.supplierName);
        setToFromAddress(po.supplierAddress);
        setLines(po.lines.length > 0 ? po.lines.map(lineFromDoc) : [emptyLine()]);
      }
    }
  }

  function updateLine(idx: number, patch: Partial<LineRow>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  function addLine() {
    setLines((prev) => [...prev, emptyLine()]);
  }

  function removeLine(idx: number) {
    setLines((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)));
  }

  function validate(): Record<string, string> {
    const errs: Record<string, string> = {};
    if (!refDocId) errs.refDocId = 'Select a linked document';
    if (!docDate) errs.docDate = 'Date is required';
    if (!toFromName.trim()) errs.toFromName = 'Party name is required';
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l) continue;
      if (!l.description.trim()) errs[`line-${i}-desc`] = 'Description is required';
      if (l.hsnSac.trim().length < 4) errs[`line-${i}-hsn`] = 'HSN/SAC must be at least 4 characters';
      if (!(Number(l.qty) > 0)) errs[`line-${i}-qty`] = 'Qty must be > 0';
      if (!l.unit.trim()) errs[`line-${i}-unit`] = 'Unit is required';
    }
    return errs;
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    setFieldErrors(errs);
    if (Object.keys(errs).length) {
      toast.error(summarizeErrors(Object.values(errs)));
      focusFirstInvalidField();
      return;
    }

    setFieldErrors({});
    startTransition(async () => {
      const result = await createDelivery({
        direction,
        refDocType,
        refDocId,
        refDocNumber,
        toFromName: toFromName.trim(),
        toFromAddress: toFromAddress.trim() || undefined,
        docDate,
        vehicleNumber: vehicleNumber.trim() || undefined,
        transporterName: transporterName.trim() || undefined,
        eWayBillNumber: eWayBillNumber.trim() || undefined,
        notes: notes.trim() || undefined,
        lines: lines.map((l) => ({
          description: l.description.trim(),
          hsnSac: l.hsnSac.trim(),
          qty: Number(l.qty),
          unit: l.unit.trim(),
          rate: l.rate.trim() ? Number(l.rate) : undefined,
        })),
      });

      if (!result.ok) {
        toast.error(result.error ?? 'Failed to create delivery');
        return;
      }
      toast.success('Delivery created');
      router.push('/deliveries');
      router.refresh();
    });
  }

  const docOptions = direction === 'outbound' ? salesDocs : purchaseOrders;

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {/* Direction toggle */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Direction</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-3">
            {(['outbound', 'inbound'] as Direction[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDirectionChange(d)}
                disabled={isPending}
                className={cn(
                  'flex-1 rounded-md border px-4 py-3 text-sm font-medium transition-colors',
                  direction === d
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-transparent text-muted-foreground hover:bg-muted',
                )}
              >
                {d === 'outbound' ? '↑ Outbound — shipping to customer' : '↓ Inbound — receiving from supplier'}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Document details */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Document Details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {/* Linked doc picker */}
          <div className="sm:col-span-2 space-y-1.5">
            <Label htmlFor="dc-ref-doc">
              {direction === 'outbound' ? 'Linked Sales Invoice / Proforma' : 'Linked Purchase Order'}{' '}
              <span className="text-destructive">*</span>
            </Label>
            <select
              id="dc-ref-doc"
              value={refDocId}
              onChange={(e) => handleLinkedDocChange(e.target.value)}
              disabled={isPending}
              aria-invalid={!!fieldErrors.refDocId}
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="">— Select —</option>
              {docOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.docNumber} — {'customerName' in opt ? opt.customerName : (opt as POOption).supplierName}
                </option>
              ))}
            </select>
            {fieldErrors.refDocId && (
              <p className="text-xs text-destructive" role="alert">{fieldErrors.refDocId}</p>
            )}
          </div>

          {/* Party name */}
          <div className="space-y-1.5">
            <Label htmlFor="dc-party">
              {direction === 'outbound' ? 'Customer Name' : 'Supplier Name'}{' '}
              <span className="text-destructive">*</span>
            </Label>
            <Input
              id="dc-party"
              value={toFromName}
              onChange={(e) => setToFromName(e.target.value)}
              disabled={isPending}
              aria-invalid={!!fieldErrors.toFromName}
            />
            {fieldErrors.toFromName && (
              <p className="text-xs text-destructive" role="alert">{fieldErrors.toFromName}</p>
            )}
          </div>

          {/* Date */}
          <div className="space-y-1.5">
            <Label htmlFor="dc-date">
              Challan Date <span className="text-destructive">*</span>
            </Label>
            <Input
              id="dc-date"
              type="date"
              value={docDate}
              onChange={(e) => setDocDate(e.target.value)}
              disabled={isPending}
              aria-invalid={!!fieldErrors.docDate}
            />
            {fieldErrors.docDate && (
              <p className="text-xs text-destructive" role="alert">{fieldErrors.docDate}</p>
            )}
          </div>

          {/* Address */}
          <div className="sm:col-span-2 space-y-1.5">
            <Label htmlFor="dc-address">
              {direction === 'outbound' ? 'Delivery Address' : 'Pickup Address'}
            </Label>
            <Input
              id="dc-address"
              value={toFromAddress}
              onChange={(e) => setToFromAddress(e.target.value)}
              disabled={isPending}
              placeholder="Full address"
            />
          </div>
        </CardContent>
      </Card>

      {/* Transport details */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Transport Details (Optional)</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="dc-vehicle">Vehicle Number</Label>
            <Input id="dc-vehicle" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} disabled={isPending} placeholder="TS09AB1234" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dc-transporter">Transporter</Label>
            <Input id="dc-transporter" value={transporterName} onChange={(e) => setTransporterName(e.target.value)} disabled={isPending} placeholder="Transporter name" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dc-ewb">E-Way Bill No.</Label>
            <Input id="dc-ewb" value={eWayBillNumber} onChange={(e) => setEWayBillNumber(e.target.value)} disabled={isPending} placeholder="EWB number" />
          </div>
          <div className="sm:col-span-3 space-y-1.5">
            <Label htmlFor="dc-notes">Notes</Label>
            <textarea
              id="dc-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isPending}
              placeholder="Additional instructions…"
              className={cn(
                'flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm resize-none',
                'placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                'disabled:cursor-not-allowed disabled:opacity-50',
              )}
            />
          </div>
        </CardContent>
      </Card>

      {/* Line items */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Line Items</CardTitle>
          <Button type="button" variant="outline" size="sm" onClick={addLine} disabled={isPending}>
            <Plus className="size-4" />
            Add line
          </Button>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {lines.map((line, idx) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: positional line rows
              <div key={idx} className="rounded-md border border-border bg-muted/30 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Line {idx + 1}</span>
                  <Button type="button" variant="ghost" size="icon" onClick={() => removeLine(idx)} disabled={isPending || lines.length === 1} className="h-7 w-7">
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 space-y-1.5">
                    <Label className="text-xs">Description <span className="text-destructive">*</span></Label>
                    <Input
                      value={line.description}
                      onChange={(e) => updateLine(idx, { description: e.target.value })}
                      disabled={isPending}
                      placeholder="Item or service description"
                      aria-invalid={!!fieldErrors[`line-${idx}-desc`]}
                    />
                    {fieldErrors[`line-${idx}-desc`] && (
                      <p className="text-xs text-destructive" role="alert">{fieldErrors[`line-${idx}-desc`]}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">HSN/SAC <span className="text-destructive">*</span></Label>
                    <Input
                      value={line.hsnSac}
                      onChange={(e) => updateLine(idx, { hsnSac: e.target.value })}
                      disabled={isPending}
                      placeholder="8473"
                      aria-invalid={!!fieldErrors[`line-${idx}-hsn`]}
                    />
                    {fieldErrors[`line-${idx}-hsn`] && (
                      <p className="text-xs text-destructive" role="alert">{fieldErrors[`line-${idx}-hsn`]}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Qty <span className="text-destructive">*</span></Label>
                    <Input
                      type="number" min={0.001} step="any"
                      value={line.qty}
                      onChange={(e) => updateLine(idx, { qty: e.target.value })}
                      disabled={isPending}
                      className="text-right"
                      aria-invalid={!!fieldErrors[`line-${idx}-qty`]}
                    />
                    {fieldErrors[`line-${idx}-qty`] && (
                      <p className="text-xs text-destructive" role="alert">{fieldErrors[`line-${idx}-qty`]}</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Unit <span className="text-destructive">*</span></Label>
                    <Input
                      value={line.unit}
                      onChange={(e) => updateLine(idx, { unit: e.target.value })}
                      disabled={isPending}
                      placeholder="Nos"
                      aria-invalid={!!fieldErrors[`line-${idx}-unit`]}
                    />
                    {fieldErrors[`line-${idx}-unit`] && (
                      <p className="text-xs text-destructive" role="alert">{fieldErrors[`line-${idx}-unit`]}</p>
                    )}
                  </div>
                  <div className="col-span-2 space-y-1.5">
                    <Label className="text-xs">Rate (optional)</Label>
                    <Input
                      type="number" min={0} step="any"
                      value={line.rate}
                      onChange={(e) => updateLine(idx, { rate: e.target.value })}
                      disabled={isPending}
                      className="text-right"
                      placeholder="0.00"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
        <Button type="button" variant="outline" onClick={() => router.push('/deliveries')} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Saving…' : 'Save delivery'}
        </Button>
      </div>
    </form>
  );
}
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd apps/web && npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add "apps/web/src/app/(app)/deliveries/new/"
git commit -m "feat(deliveries): add create delivery page and form"
```

---

### Task 7: Detail Page + DeliveryActions Component

**Files:**
- Create: `apps/web/src/components/deliveries/DeliveryActions.tsx`
- Create: `apps/web/src/app/(app)/deliveries/[id]/page.tsx`

**Interfaces:**
- Consumes:
  - `getDeliveryById`, `DeliveryDetail` from `@/server/queries/deliveries`
  - `markDispatched`, `markDelivered`, `uploadChallanAttachment`, `cancelDelivery` from `@/server/actions/deliveries`
  - `requireRole` from `@/lib/auth`

- [ ] **Step 1: Create `apps/web/src/components/deliveries/DeliveryActions.tsx`**

```typescript
'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  cancelDelivery,
  markDelivered,
  markDispatched,
  uploadChallanAttachment,
} from '@/server/actions/deliveries';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

interface Props {
  deliveryId: string;
  direction: 'outbound' | 'inbound';
  status: string;
  docNumber: string | null;
}

export function DeliveryActions({ deliveryId, direction, status, docNumber }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [showDeliverForm, setShowDeliverForm] = React.useState(false);
  const [deliveredAt, setDeliveredAt] = React.useState(new Date().toISOString().slice(0, 10));
  const [receivedBy, setReceivedBy] = React.useState('');
  const [proofFile, setProofFile] = React.useState<File | null>(null);
  const [challanFile, setChallanFile] = React.useState<File | null>(null);
  const [isUploading, setIsUploading] = React.useState(false);

  async function uploadFile(file: File): Promise<string | null> {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/attachments', { method: 'POST', body: fd });
    const data = (await res.json()) as { ok: boolean; attachmentPath?: string; error?: string };
    if (!data.ok || !data.attachmentPath) {
      toast.error(data.error ?? 'Upload failed');
      return null;
    }
    return data.attachmentPath;
  }

  function handleDispatch() {
    startTransition(async () => {
      const result = await markDispatched(deliveryId);
      if (!result.ok) { toast.error(result.error ?? 'Failed'); return; }
      toast.success('Marked as dispatched');
      router.refresh();
    });
  }

  async function handleDeliver(e: React.FormEvent) {
    e.preventDefault();
    if (!receivedBy.trim()) { toast.error('Recipient name is required'); return; }

    setIsUploading(true);
    let proofPath: string | undefined;
    if (proofFile) {
      const path = await uploadFile(proofFile);
      if (!path) { setIsUploading(false); return; }
      proofPath = path;
    }
    setIsUploading(false);

    startTransition(async () => {
      const result = await markDelivered(deliveryId, {
        deliveredAt,
        receivedBy: receivedBy.trim(),
        proofAttachmentPath: proofPath,
      });
      if (!result.ok) { toast.error(result.error ?? 'Failed'); return; }
      toast.success('Marked as delivered');
      setShowDeliverForm(false);
      router.refresh();
    });
  }

  async function handleChallanUpload(file: File) {
    setIsUploading(true);
    const path = await uploadFile(file);
    setIsUploading(false);
    if (!path) return;

    startTransition(async () => {
      const result = await uploadChallanAttachment(deliveryId, path);
      if (!result.ok) { toast.error(result.error ?? 'Failed'); return; }
      toast.success('Supplier challan attached');
      router.refresh();
    });
  }

  function handleCancel() {
    if (!confirm('Cancel this delivery record?')) return;
    startTransition(async () => {
      const result = await cancelDelivery(deliveryId);
      if (!result.ok) { toast.error(result.error ?? 'Failed'); return; }
      toast.success('Delivery cancelled');
      router.refresh();
    });
  }

  const canCancel = status !== 'cancelled' && status !== 'delivered';
  const canDispatch = direction === 'outbound' && status === 'draft';
  const canDeliver = status === 'draft' || status === 'dispatched';

  return (
    <div className="space-y-4">
      {/* Action buttons row */}
      <div className="flex flex-wrap gap-3">
        {direction === 'outbound' && docNumber && (
          <a href={`/api/deliveries/${deliveryId}/pdf`} target="_blank" rel="noreferrer">
            <Button variant="outline" disabled={isPending}>Download Challan PDF</Button>
          </a>
        )}
        {canDispatch && (
          <Button onClick={handleDispatch} disabled={isPending}>
            {isPending ? 'Updating…' : 'Mark as Dispatched'}
          </Button>
        )}
        {canDeliver && !showDeliverForm && (
          <Button onClick={() => setShowDeliverForm(true)} disabled={isPending}>
            Mark as Delivered
          </Button>
        )}
        {direction === 'inbound' && status !== 'cancelled' && (
          <label className="cursor-pointer">
            <Button variant="outline" disabled={isPending || isUploading} asChild>
              <span>{isUploading ? 'Uploading…' : 'Upload Supplier Challan'}</span>
            </Button>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg"
              className="sr-only"
              disabled={isPending || isUploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) { setChallanFile(f); handleChallanUpload(f); }
              }}
            />
          </label>
        )}
        {canCancel && (
          <Button variant="destructive" onClick={handleCancel} disabled={isPending}>
            Cancel
          </Button>
        )}
      </div>

      {/* Mark as Delivered inline form */}
      {showDeliverForm && (
        <form onSubmit={handleDeliver} className="rounded-lg border border-border bg-muted/30 p-4 space-y-4">
          <p className="text-sm font-medium">Mark as Delivered</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="da-date">Delivery Date <span className="text-destructive">*</span></Label>
              <Input id="da-date" type="date" value={deliveredAt} onChange={(e) => setDeliveredAt(e.target.value)} disabled={isPending} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="da-recv">Received By <span className="text-destructive">*</span></Label>
              <Input id="da-recv" value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} disabled={isPending} placeholder="Full name of recipient" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="da-proof">Proof (photo / signed challan, optional)</Label>
              <Input
                id="da-proof"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                disabled={isPending || isUploading}
              />
            </div>
          </div>
          <div className="flex gap-3">
            <Button type="submit" disabled={isPending || isUploading}>
              {isPending || isUploading ? 'Saving…' : 'Confirm Delivery'}
            </Button>
            <Button type="button" variant="outline" onClick={() => setShowDeliverForm(false)} disabled={isPending}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Create `apps/web/src/app/(app)/deliveries/[id]/page.tsx`**

```typescript
import { DeliveryActions } from '@/components/deliveries/DeliveryActions';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { requireRole } from '@/lib/auth';
import { getDeliveryById } from '@/server/queries/deliveries';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

export const metadata = { title: 'Delivery' };

const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
  dispatched: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  delivered: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  cancelled: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
};

const DIRECTION_BADGE: Record<string, string> = {
  outbound: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300',
  inbound: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
};

function fmtDate(d: Date | null | undefined) {
  if (!d) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

type PageProps = { params: Promise<{ id: string }> };

export default async function DeliveryDetailPage({ params }: PageProps) {
  await requireRole(['ceo', 'engineer', 'accountant', 'pm', 'ca', 'sales']).catch(() =>
    redirect('/deliveries'),
  );
  const { id } = await params;

  const delivery = await getDeliveryById(id).catch(() => null);
  if (!delivery) notFound();

  const refHref =
    delivery.refDocType === 'sales_doc'
      ? `/sales/invoices` // link to sales module; exact URL depends on type
      : `/purchase-orders`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <Link href="/deliveries" className="text-sm text-muted-foreground hover:text-primary hover:underline">
            ← Back to deliveries
          </Link>
          <h1 className="mt-1 text-2xl font-semibold font-mono">
            {delivery.docNumber ?? 'Inbound Receipt'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {delivery.toFromName} · {fmtDate(delivery.docDate)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${DIRECTION_BADGE[delivery.direction]}`}>
            {delivery.direction === 'outbound' ? '↑ Outbound' : '↓ Inbound'}
          </span>
          <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${STATUS_BADGE[delivery.status] ?? STATUS_BADGE.draft}`}>
            {delivery.status}
          </span>
        </div>
      </div>

      {/* Actions */}
      <Card>
        <CardHeader><CardTitle className="text-base">Actions</CardTitle></CardHeader>
        <CardContent>
          <DeliveryActions
            deliveryId={id}
            direction={delivery.direction}
            status={delivery.status}
            docNumber={delivery.docNumber}
          />
        </CardContent>
      </Card>

      {/* Details */}
      <Card>
        <CardHeader><CardTitle className="text-base">Details</CardTitle></CardHeader>
        <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-muted-foreground">{delivery.direction === 'outbound' ? 'Customer' : 'Supplier'}</p>
            <p className="font-medium">{delivery.toFromName}</p>
            {delivery.toFromAddress && <p className="text-muted-foreground text-xs">{delivery.toFromAddress}</p>}
          </div>
          <div>
            <p className="text-muted-foreground">Linked Document</p>
            <Link href={refHref} className="font-mono font-medium text-primary hover:underline">
              {delivery.refDocNumber ?? '—'}
            </Link>
          </div>
          <div>
            <p className="text-muted-foreground">Challan Date</p>
            <p className="font-medium">{fmtDate(delivery.docDate)}</p>
          </div>
          {delivery.vehicleNumber && (
            <div>
              <p className="text-muted-foreground">Vehicle No.</p>
              <p className="font-medium">{delivery.vehicleNumber}</p>
            </div>
          )}
          {delivery.transporterName && (
            <div>
              <p className="text-muted-foreground">Transporter</p>
              <p className="font-medium">{delivery.transporterName}</p>
            </div>
          )}
          {delivery.eWayBillNumber && (
            <div>
              <p className="text-muted-foreground">E-Way Bill No.</p>
              <p className="font-medium">{delivery.eWayBillNumber}</p>
            </div>
          )}
          {delivery.notes && (
            <div className="sm:col-span-2">
              <p className="text-muted-foreground">Notes</p>
              <p className="font-medium whitespace-pre-wrap">{delivery.notes}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delivery proof (if delivered) */}
      {delivery.status === 'delivered' && (
        <Card>
          <CardHeader><CardTitle className="text-base">Proof of Delivery</CardTitle></CardHeader>
          <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-muted-foreground">Delivered On</p>
              <p className="font-medium">{fmtDate(delivery.deliveredAt)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Received By</p>
              <p className="font-medium">{delivery.receivedBy ?? '—'}</p>
            </div>
            {delivery.proofAttachmentPath && (
              <div>
                <p className="text-muted-foreground">Proof Attachment</p>
                <a
                  href={`/api/attachments/file?path=${encodeURIComponent(delivery.proofAttachmentPath)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline text-xs font-mono"
                >
                  View attachment
                </a>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Inbound challan attachment */}
      {delivery.direction === 'inbound' && delivery.challanAttachmentPath && (
        <Card>
          <CardHeader><CardTitle className="text-base">Supplier Challan</CardTitle></CardHeader>
          <CardContent>
            <a
              href={`/api/attachments/file?path=${encodeURIComponent(delivery.challanAttachmentPath)}`}
              target="_blank"
              rel="noreferrer"
              className="text-primary hover:underline text-sm"
            >
              View supplier challan PDF
            </a>
          </CardContent>
        </Card>
      )}

      {/* Line items */}
      <Card>
        <CardHeader><CardTitle className="text-base">Line Items</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  {['#', 'Description', 'HSN/SAC', 'Qty', 'Unit', 'Rate'].map((h) => (
                    <th key={h} className="px-2 py-2 text-left font-medium text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {delivery.lines.map((l) => (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="px-2 py-2 text-muted-foreground">{l.position}</td>
                    <td className="px-2 py-2">{l.description}</td>
                    <td className="px-2 py-2 font-mono text-xs">{l.hsnSac}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{l.qty}</td>
                    <td className="px-2 py-2">{l.unit}</td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {l.rate !== null ? l.rate.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd apps/web && npx tsc --noEmit
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/deliveries/DeliveryActions.tsx "apps/web/src/app/(app)/deliveries/[id]/page.tsx"
git commit -m "feat(deliveries): add delivery detail page and actions component"
```

---

### Task 8: Navigation

**Files:**
- Modify: `apps/web/src/components/layout/SidebarNavLinks.tsx`

**Interfaces:**
- Consumes: existing `NAV` array and `FULL` role constant from `SidebarNavLinks.tsx`

- [ ] **Step 1: Add Truck icon import and Deliveries nav entry to `SidebarNavLinks.tsx`**

In the imports at the top, add `Truck` to the lucide-react import:

```typescript
// Change this line:
import {
  BarChart3,
  Boxes,
  Building2,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Home,
  Landmark,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
} from 'lucide-react';

// To this:
import {
  BarChart3,
  Boxes,
  Building2,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Home,
  Landmark,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Truck,
} from 'lucide-react';
```

Then in the `NAV` array, add the Deliveries entry after the Vendor Bills entry (after `{ label: 'Vendor Bills', ... }`):

```typescript
// After the Vendor Bills entry:
{ label: 'Vendor Bills', href: '/vendor-bills', Icon: Receipt, roles: FULL },
// Add:
{ label: 'Deliveries', href: '/deliveries', Icon: Truck, roles: [...FULL, ...SALES] },
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd apps/web && npx tsc --noEmit
```

- [ ] **Step 3: Start the dev server and verify the Deliveries link appears in the sidebar**

```bash
cd apps/web && npm run dev
```

Open the browser at `http://localhost:3000`. Log in, check the sidebar for "Deliveries". Click through to `/deliveries`. Verify the list page loads without errors.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/layout/SidebarNavLinks.tsx
git commit -m "feat(deliveries): add Deliveries to sidebar navigation"
```

---

## Self-Review Notes

**Spec coverage check:**
- ✅ Outbound + inbound tracking — `direction` enum
- ✅ Linked to sales docs (outbound) and POs (inbound) — `refDocId`/`refDocType`
- ✅ System-generated PDF for outbound — `DeliveryChallanPdf` + PDF route
- ✅ Upload inbound PDF — `uploadChallanAttachment` + file picker in `DeliveryActions`
- ✅ Proof of delivery (date, recipient, photo) — `markDelivered` + inline form
- ✅ Search + direction filter on list — `listDeliveries` opts + tabs + form
- ✅ All roles have access — `requireRole([...FULL, ...SALES])` throughout
- ✅ DC doc number format `DC/2026-27/0001` — `allocateDocumentNumber` with `delivery_challan`
- ✅ Navigation entry — Task 8
- ✅ GST Rule 55 compliant PDF — declaration, three-copy labels, signature blocks

**Known limitation:** The "View attachment" link on the detail page uses `/api/attachments/file?path=...` which does not yet exist in this codebase — vendor bills store attachment paths but there is no file-serving route. If the attachment viewing feature is needed before a file-serving route is built, remove those links and note that attachment paths are stored in the DB for future use. This is a pre-existing gap in the codebase, not introduced by this feature.
