import 'server-only';
import { appOrganization, appPayment, appVendorBill } from '@/db/schema';
import { db } from '@/lib/db';
import { and, asc, desc, eq, notInArray } from 'drizzle-orm';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PaymentRow {
  id: string;
  paymentDate: Date;
  paymentMode: string;
  referenceNumber: string | null;
  grossAmount: string;
  tdsAmount: string;
  netAmount: string;
  tdsSection: string;
  supplierName: string | null;
  billNumber: string | null;
  notes: string | null;
  createdAt: Date;
}

/** A vendor bill still carrying an unpaid balance. */
export interface PayableDueRow {
  id: string;
  billNumber: string;
  supplierName: string | null;
  dueDate: Date;
  status: string;
  total: string;
  paid: string;
  due: number;
}

// ---------------------------------------------------------------------------
// listPayments — money paid OUT to vendors, newest first
// ---------------------------------------------------------------------------

export async function listPayments(orgId?: string): Promise<PaymentRow[]> {
  const rows = await db
    .select({
      id: appPayment.id,
      paymentDate: appPayment.paymentDate,
      paymentMode: appPayment.paymentMode,
      referenceNumber: appPayment.referenceNumber,
      grossAmount: appPayment.grossAmount,
      tdsAmount: appPayment.tdsAmount,
      netAmount: appPayment.netAmount,
      tdsSection: appPayment.tdsSection,
      supplierName: appOrganization.legalName,
      billNumber: appVendorBill.billNumber,
      notes: appPayment.notes,
      createdAt: appPayment.createdAt,
    })
    .from(appPayment)
    .leftJoin(appOrganization, eq(appPayment.organizationId, appOrganization.id))
    .leftJoin(appVendorBill, eq(appPayment.vendorBillId, appVendorBill.id))
    .where(orgId ? eq(appPayment.orgId, orgId) : undefined)
    .orderBy(desc(appPayment.paymentDate))
    .limit(100);

  return rows as PaymentRow[];
}

// ---------------------------------------------------------------------------
// listPayablesDue — vendor bills with an outstanding balance (money still owed)
// ---------------------------------------------------------------------------

export async function listPayablesDue(orgId: string): Promise<PayableDueRow[]> {
  const rows = await db
    .select({
      id: appVendorBill.id,
      billNumber: appVendorBill.billNumber,
      supplierName: appOrganization.legalName,
      dueDate: appVendorBill.dueDate,
      status: appVendorBill.status,
      total: appVendorBill.total,
      paid: appVendorBill.paidAmount,
    })
    .from(appVendorBill)
    .leftJoin(appOrganization, eq(appVendorBill.organizationId, appOrganization.id))
    .where(
      and(
        eq(appVendorBill.orgId, orgId),
        // Drafts aren't owed yet; paid/cancelled carry no balance.
        notInArray(appVendorBill.status, ['draft', 'paid', 'cancelled']),
      ),
    )
    .orderBy(asc(appVendorBill.dueDate));

  return rows
    .map((r) => ({ ...r, due: Number(r.total) - Number(r.paid) }))
    .filter((r) => r.due > 0.005);
}
