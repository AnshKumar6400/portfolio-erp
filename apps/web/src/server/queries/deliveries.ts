import 'server-only';

import {
  appDelivery,
  appDeliveryLine,
  appPurchaseOrder,
  appPurchaseOrderLine,
  appSalesDoc,
  appSalesDocLine,
} from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, asc, desc, eq, ilike, inArray, or } from 'drizzle-orm';

const NIL_ORG = '00000000-0000-0000-0000-000000000000';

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
  const orgId = (await auth())?.user?.orgId ?? NIL_ORG;

  const conditions = [eq(appDelivery.orgId, orgId)];

  if (direction === 'outbound' || direction === 'inbound') {
    conditions.push(eq(appDelivery.direction, direction));
  }

  if (search?.trim()) {
    const term = `%${search.trim()}%`;
    const searchCond = or(
      ilike(appDelivery.toFromName, term),
      ilike(appDelivery.refDocNumber, term),
      ilike(appDelivery.docNumber, term),
    );
    if (searchCond) conditions.push(searchCond);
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
  const orgId = (await auth())?.user?.orgId ?? NIL_ORG;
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
