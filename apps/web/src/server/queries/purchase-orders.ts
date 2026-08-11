import 'server-only';

import { appOrganization, appPurchaseOrder, appPurchaseOrderLine } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, asc, desc, eq } from 'drizzle-orm';

// A non-existent org is safer than issuing an unscoped procurement query when
// these helpers are called from a page without a valid session.
const NIL_ORG = '00000000-0000-0000-0000-000000000000';

export type POSummaryRow = {
  id: string;
  docNumber: string;
  supplierName: string;
  docDate: Date;
  status: string;
  createdAt: Date;
};

export async function listPurchaseOrders(opts: { status?: string } = {}): Promise<POSummaryRow[]> {
  const { status } = opts;
  const orgId = (await auth())?.user?.orgId ?? NIL_ORG;

  const baseQuery = db
    .select({
      id: appPurchaseOrder.id,
      docNumber: appPurchaseOrder.docNumber,
      supplierName: appOrganization.legalName,
      docDate: appPurchaseOrder.docDate,
      status: appPurchaseOrder.status,
      createdAt: appPurchaseOrder.createdAt,
    })
    .from(appPurchaseOrder)
    .innerJoin(appOrganization, eq(appPurchaseOrder.organizationId, appOrganization.id));

  const rows = status
    ? await baseQuery
        .where(and(eq(appPurchaseOrder.orgId, orgId), eq(appPurchaseOrder.status, status as never)))
        .orderBy(desc(appPurchaseOrder.createdAt))
    : await baseQuery
        .where(eq(appPurchaseOrder.orgId, orgId))
        .orderBy(desc(appPurchaseOrder.createdAt));

  return rows.map((r) => ({
    id: r.id,
    docNumber: r.docNumber,
    supplierName: r.supplierName,
    docDate: r.docDate,
    status: r.status as string,
    createdAt: r.createdAt,
  }));
}

export type PODetail = {
  id: string;
  docNumber: string;
  organizationId: string;
  supplierName: string;
  supplierSnapshot: Record<string, unknown>;
  docDate: Date;
  expectedDeliveryDate: Date | null;
  status: string;
  notes: string | null;
  createdAt: Date;
  lines: {
    id: string;
    itemId: string | null;
    position: number;
    description: string;
    hsnSac: string;
    qty: number;
    receivedQty: number;
  }[];
};

export type POFull = {
  id: string;
  docNumber: string;
  organizationId: string;
  supplierName: string;
  supplierSnapshot: Record<string, unknown>;
  contactId: string | null;
  docDate: Date;
  expectedDeliveryDate: Date | null;
  status: string;
  notes: string | null;
  subtotal: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  lines: {
    position: number;
    description: string;
    hsnSac: string;
    qty: number;
    unitRate: string;
    taxableValue: string;
    gstRate: string;
    lineTotal: string;
  }[];
};

/** Full PO with financials + lines, scoped to org. For PDF + vendor email. */
export async function getPurchaseOrderFull(id: string, orgId: string): Promise<POFull | null> {
  const [head] = await db
    .select()
    .from(appPurchaseOrder)
    .where(and(eq(appPurchaseOrder.id, id), eq(appPurchaseOrder.orgId, orgId)))
    .limit(1);
  if (!head) return null;

  const [org] = await db
    .select({ legalName: appOrganization.legalName })
    .from(appOrganization)
    .where(eq(appOrganization.id, head.organizationId))
    .limit(1);

  const lineRows = await db
    .select()
    .from(appPurchaseOrderLine)
    .where(eq(appPurchaseOrderLine.poId, id))
    .orderBy(asc(appPurchaseOrderLine.position));

  return {
    id: head.id,
    docNumber: head.docNumber,
    organizationId: head.organizationId,
    supplierName: org?.legalName ?? '—',
    supplierSnapshot: (head.supplierSnapshot ?? {}) as Record<string, unknown>,
    contactId: head.contactId,
    docDate: head.docDate,
    expectedDeliveryDate: head.expectedDeliveryDate,
    status: head.status as string,
    notes: head.notes,
    subtotal: head.subtotal,
    cgst: head.cgst,
    sgst: head.sgst,
    igst: head.igst,
    total: head.total,
    lines: lineRows.map((l) => ({
      position: l.position,
      description: l.description,
      hsnSac: l.hsnSac,
      qty: Number(l.qty),
      unitRate: l.unitRate,
      taxableValue: l.taxableValue,
      gstRate: l.gstRate,
      lineTotal: l.lineTotal,
    })),
  };
}

export async function getPurchaseOrderById(id: string): Promise<PODetail | null> {
  const orgId = (await auth())?.user?.orgId ?? NIL_ORG;
  const [head] = await db
    .select({
      id: appPurchaseOrder.id,
      docNumber: appPurchaseOrder.docNumber,
      organizationId: appPurchaseOrder.organizationId,
      supplierName: appOrganization.legalName,
      supplierSnapshot: appPurchaseOrder.supplierSnapshot,
      docDate: appPurchaseOrder.docDate,
      expectedDeliveryDate: appPurchaseOrder.expectedDeliveryDate,
      status: appPurchaseOrder.status,
      notes: appPurchaseOrder.notes,
      createdAt: appPurchaseOrder.createdAt,
    })
    .from(appPurchaseOrder)
    .innerJoin(appOrganization, eq(appPurchaseOrder.organizationId, appOrganization.id))
    .where(and(eq(appPurchaseOrder.id, id), eq(appPurchaseOrder.orgId, orgId)))
    .limit(1);

  if (!head) return null;

  const lineRows = await db
    .select({
      id: appPurchaseOrderLine.id,
      itemId: appPurchaseOrderLine.itemId,
      position: appPurchaseOrderLine.position,
      description: appPurchaseOrderLine.description,
      hsnSac: appPurchaseOrderLine.hsnSac,
      qty: appPurchaseOrderLine.qty,
      receivedQty: appPurchaseOrderLine.receivedQty,
    })
    .from(appPurchaseOrderLine)
    .where(eq(appPurchaseOrderLine.poId, id))
    .orderBy(asc(appPurchaseOrderLine.position));

  return {
    id: head.id,
    docNumber: head.docNumber,
    organizationId: head.organizationId,
    supplierName: head.supplierName,
    supplierSnapshot: (head.supplierSnapshot ?? {}) as Record<string, unknown>,
    docDate: head.docDate,
    expectedDeliveryDate: head.expectedDeliveryDate,
    status: head.status as string,
    notes: head.notes,
    createdAt: head.createdAt,
    lines: lineRows.map((l) => ({
      id: l.id,
      itemId: l.itemId,
      position: l.position,
      description: l.description,
      hsnSac: l.hsnSac,
      qty: Number(l.qty),
      receivedQty: Number(l.receivedQty),
    })),
  };
}
