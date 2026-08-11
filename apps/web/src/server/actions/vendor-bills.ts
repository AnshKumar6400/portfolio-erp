'use server';

import { appContact, appPurchaseOrder, appVendorBill, appVendorBillLine } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { computeBillSettlement, round2 } from '@/lib/bill-settlement';
import { db } from '@/lib/db';
import { PROCUREMENT_ROLES } from '@/lib/roles';
import { getPrimaryContact } from '@/server/queries/contacts';
import { getVendorById } from '@/server/queries/vendors';
import { type VendorBillInput, vendorBillInputSchema } from '@/server/schemas/vendor-bill';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

const ORG_STATE_CODE = '36';

type ActionResult = { ok: true; id: string } | { ok: false; error: string };
type UpdateResult = { ok: true } | { ok: false; error: string };

export async function createVendorBill(input: VendorBillInput): Promise<ActionResult> {
  const session = await requireRole(PROCUREMENT_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = vendorBillInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.errors[0]?.message ?? 'Validation failed',
    };
  }

  const data = parsed.data;

  const supplier = await getVendorById(data.organizationId, orgId);
  if (!supplier) {
    return { ok: false, error: 'Supplier not found' };
  }

  // A linked PO/contact must belong to both this tenant and the selected
  // supplier. Foreign keys alone do not enforce either relationship.
  if (data.poId) {
    const [po] = await db
      .select({ id: appPurchaseOrder.id })
      .from(appPurchaseOrder)
      .where(
        and(
          eq(appPurchaseOrder.id, data.poId),
          eq(appPurchaseOrder.orgId, orgId),
          eq(appPurchaseOrder.organizationId, data.organizationId),
        ),
      )
      .limit(1);
    if (!po) return { ok: false, error: 'Purchase order does not belong to this supplier' };
  }

  if (data.contactId) {
    const [contact] = await db
      .select({ id: appContact.id })
      .from(appContact)
      .where(
        and(
          eq(appContact.id, data.contactId),
          eq(appContact.orgId, orgId),
          eq(appContact.organizationId, data.organizationId),
        ),
      )
      .limit(1);
    if (!contact) return { ok: false, error: 'Contact does not belong to this supplier' };
  }

  // Resolve optional contactId; fall back to primary contact, else null
  let resolvedContactId: string | null = data.contactId ?? null;
  if (!resolvedContactId) {
    const primary = await getPrimaryContact(data.organizationId, orgId);
    resolvedContactId = primary?.id ?? null;
  }

  const supplierAddress = (supplier.billingAddress ?? {}) as {
    stateCode?: string;
  };
  const supplierStateCode = supplierAddress.stateCode ?? '';
  const isInterState = supplierStateCode !== ORG_STATE_CODE;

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

  const subtotal = round2(computedLines.reduce((acc, l) => acc + Number(l.taxableValue), 0));
  const cgst = round2(computedLines.reduce((acc, l) => acc + Number(l.cgstAmount), 0));
  const sgst = round2(computedLines.reduce((acc, l) => acc + Number(l.sgstAmount), 0));
  const igst = round2(computedLines.reduce((acc, l) => acc + Number(l.igstAmount), 0));
  const total = round2(subtotal + cgst + sgst + igst);

  const supplierSnapshot = {
    id: supplier.id,
    legalName: supplier.legalName,
    gstin: supplier.gstin,
    pan: supplier.pan,
    msme: supplier.msme,
    billingAddress: supplier.billingAddress,
  };

  try {
    const newId = await db.transaction(async (tx) => {
      const [billRow] = await tx
        .insert(appVendorBill)
        .values({
          orgId,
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

      await tx.insert(appVendorBillLine).values(computedLines.map((l) => ({ ...l, billId })));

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
}

export async function markBillPaid(id: string, paidAmount: number): Promise<UpdateResult> {
  const session = await requireRole(PROCUREMENT_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  if (!Number.isFinite(paidAmount) || paidAmount < 0) {
    return { ok: false, error: 'Paid amount must be a non-negative number' };
  }

  const [bill] = await db
    .select({
      total: appVendorBill.total,
      paidAmount: appVendorBill.paidAmount,
      tdsAmount: appVendorBill.tdsAmount,
      status: appVendorBill.status,
    })
    .from(appVendorBill)
    .where(and(eq(appVendorBill.id, id), eq(appVendorBill.orgId, orgId)))
    .limit(1);

  if (!bill) return { ok: false, error: 'Vendor bill not found' };

  // A bill is settled once net paid + TDS already withheld covers the total.
  const s = computeBillSettlement({
    total: Number(bill.total),
    currentPaid: Number(bill.paidAmount),
    currentTds: Number(bill.tdsAmount),
    addPaid: paidAmount,
  });
  const nextStatus = s.status === 'unchanged' ? bill.status : s.status;

  await db
    .update(appVendorBill)
    .set({
      paidAmount: s.newPaid.toFixed(2),
      status: nextStatus as typeof bill.status,
      updatedAt: new Date(),
    })
    .where(and(eq(appVendorBill.id, id), eq(appVendorBill.orgId, orgId)));

  revalidatePath('/vendor-bills');
  revalidatePath(`/vendor-bills/${id}`);
  return { ok: true };
}
