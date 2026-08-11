import 'server-only';
import { appOrganization, appVendorBill, appVendorBillLine } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, asc, desc, eq, gte, lt, lte, notInArray, sql } from 'drizzle-orm';

const NIL_ORG = '00000000-0000-0000-0000-000000000000';

export type VendorBillRow = {
  id: string;
  billNumber: string;
  organizationId: string;
  supplierName: string;
  billDate: Date;
  dueDate: Date;
  total: number;
  paidAmount: number;
  status: string;
  gstr2bMatched: boolean;
};

export async function listVendorBills(
  opts: { organizationId?: string } = {},
): Promise<VendorBillRow[]> {
  const { organizationId } = opts;
  const orgId = (await auth())?.user?.orgId ?? NIL_ORG;

  const baseQuery = db
    .select({
      id: appVendorBill.id,
      billNumber: appVendorBill.billNumber,
      organizationId: appVendorBill.organizationId,
      supplierName: appOrganization.legalName,
      billDate: appVendorBill.billDate,
      dueDate: appVendorBill.dueDate,
      total: appVendorBill.total,
      paidAmount: appVendorBill.paidAmount,
      status: appVendorBill.status,
      gstr2bMatched: appVendorBill.gstr2bMatched,
    })
    .from(appVendorBill)
    .innerJoin(appOrganization, eq(appVendorBill.organizationId, appOrganization.id));

  const rows = organizationId
    ? await baseQuery
        .where(
          and(eq(appVendorBill.orgId, orgId), eq(appVendorBill.organizationId, organizationId)),
        )
        .orderBy(desc(appVendorBill.billDate))
    : await baseQuery.where(eq(appVendorBill.orgId, orgId)).orderBy(desc(appVendorBill.billDate));

  return rows.map((r) => ({
    id: r.id,
    billNumber: r.billNumber,
    organizationId: r.organizationId,
    supplierName: r.supplierName,
    billDate: r.billDate,
    dueDate: r.dueDate,
    total: Number(r.total),
    paidAmount: Number(r.paidAmount),
    status: r.status,
    gstr2bMatched: r.gstr2bMatched,
  }));
}

export async function getVendorBillStats(): Promise<{
  outstanding: number;
  dueThisWeek: number;
  overdue: number;
}> {
  const orgId = (await auth())?.user?.orgId ?? NIL_ORG;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const inSevenDays = new Date(today);
  inSevenDays.setDate(today.getDate() + 7);

  const closedStatuses: string[] = ['paid', 'cancelled'];

  const outstandingExpr = sql<string>`COALESCE(SUM(${appVendorBill.total} - ${appVendorBill.paidAmount}), 0)`;

  const [outstandingRow] = await db
    .select({ value: outstandingExpr })
    .from(appVendorBill)
    .where(
      and(
        eq(appVendorBill.orgId, orgId),
        notInArray(appVendorBill.status, closedStatuses as unknown as ('paid' | 'cancelled')[]),
      ),
    );

  const [dueThisWeekRow] = await db
    .select({ value: outstandingExpr })
    .from(appVendorBill)
    .where(
      and(
        eq(appVendorBill.orgId, orgId),
        notInArray(appVendorBill.status, closedStatuses as unknown as ('paid' | 'cancelled')[]),
        gte(appVendorBill.dueDate, today),
        lte(appVendorBill.dueDate, inSevenDays),
      ),
    );

  const [overdueRow] = await db
    .select({ value: outstandingExpr })
    .from(appVendorBill)
    .where(
      and(
        eq(appVendorBill.orgId, orgId),
        notInArray(appVendorBill.status, closedStatuses as unknown as ('paid' | 'cancelled')[]),
        lt(appVendorBill.dueDate, today),
      ),
    );

  return {
    outstanding: Number(outstandingRow?.value ?? 0),
    dueThisWeek: Number(dueThisWeekRow?.value ?? 0),
    overdue: Number(overdueRow?.value ?? 0),
  };
}

// ---------------------------------------------------------------------------
// getVendorBillById — detail view with joined organization + ordered lines
// ---------------------------------------------------------------------------

export type VendorBillDetail = {
  id: string;
  billNumber: string;
  organizationId: string;
  supplierName: string;
  supplierSnapshot: Record<string, unknown>;
  billDate: Date;
  dueDate: Date;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  tdsAmount: number;
  total: number;
  paidAmount: number;
  status: string;
  gstr2bMatched: boolean;
  notes: string | null;
  createdAt: Date;
  lines: {
    id: string;
    position: number;
    description: string;
    hsnSac: string;
    qty: number;
    unitRate: number;
    taxableValue: number;
    gstRate: number;
    lineTotal: number;
  }[];
};

export async function getVendorBillById(id: string): Promise<VendorBillDetail | null> {
  const orgId = (await auth())?.user?.orgId ?? NIL_ORG;
  const [billRow] = await db
    .select({
      id: appVendorBill.id,
      billNumber: appVendorBill.billNumber,
      organizationId: appVendorBill.organizationId,
      supplierName: appOrganization.legalName,
      supplierSnapshot: appVendorBill.supplierSnapshot,
      billDate: appVendorBill.billDate,
      dueDate: appVendorBill.dueDate,
      subtotal: appVendorBill.subtotal,
      cgst: appVendorBill.cgst,
      sgst: appVendorBill.sgst,
      igst: appVendorBill.igst,
      tdsAmount: appVendorBill.tdsAmount,
      total: appVendorBill.total,
      paidAmount: appVendorBill.paidAmount,
      status: appVendorBill.status,
      gstr2bMatched: appVendorBill.gstr2bMatched,
      notes: appVendorBill.notes,
      createdAt: appVendorBill.createdAt,
    })
    .from(appVendorBill)
    .innerJoin(appOrganization, eq(appVendorBill.organizationId, appOrganization.id))
    .where(and(eq(appVendorBill.id, id), eq(appVendorBill.orgId, orgId)))
    .limit(1);

  if (!billRow) return null;

  const lineRows = await db
    .select({
      id: appVendorBillLine.id,
      position: appVendorBillLine.position,
      description: appVendorBillLine.description,
      hsnSac: appVendorBillLine.hsnSac,
      qty: appVendorBillLine.qty,
      unitRate: appVendorBillLine.unitRate,
      taxableValue: appVendorBillLine.taxableValue,
      gstRate: appVendorBillLine.gstRate,
      lineTotal: appVendorBillLine.lineTotal,
    })
    .from(appVendorBillLine)
    .where(eq(appVendorBillLine.billId, id))
    .orderBy(asc(appVendorBillLine.position));

  return {
    id: billRow.id,
    billNumber: billRow.billNumber,
    organizationId: billRow.organizationId,
    supplierName: billRow.supplierName,
    supplierSnapshot: (billRow.supplierSnapshot ?? {}) as Record<string, unknown>,
    billDate: billRow.billDate,
    dueDate: billRow.dueDate,
    subtotal: Number(billRow.subtotal),
    cgst: Number(billRow.cgst),
    sgst: Number(billRow.sgst),
    igst: Number(billRow.igst),
    tdsAmount: Number(billRow.tdsAmount),
    total: Number(billRow.total),
    paidAmount: Number(billRow.paidAmount),
    status: billRow.status,
    gstr2bMatched: billRow.gstr2bMatched,
    notes: billRow.notes,
    createdAt: billRow.createdAt,
    lines: lineRows.map((l) => ({
      id: l.id,
      position: l.position,
      description: l.description,
      hsnSac: l.hsnSac,
      qty: Number(l.qty),
      unitRate: Number(l.unitRate),
      taxableValue: Number(l.taxableValue),
      gstRate: Number(l.gstRate),
      lineTotal: Number(l.lineTotal),
    })),
  };
}
