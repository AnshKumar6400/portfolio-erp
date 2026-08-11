'use server';

import { appApproval, appOrganization, appPurchaseOrder, appPurchaseOrderLine } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { ADMIN_ROLES, PROCUREMENT_ROLES } from '@/lib/roles';
import { allocateDocumentNumber } from '@/server/document-sequence';
import { getPrimaryContact } from '@/server/queries/contacts';
import { type PurchaseOrderInput, purchaseOrderInputSchema } from '@/server/schemas/purchase-order';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

type ActionResult = { ok: boolean; id?: string; error?: string };

function deriveFy(date: Date): string {
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  return `${fyStart}-${String(fyStart + 1).slice(-2)}`;
}

export async function createPurchaseOrder(input: PurchaseOrderInput): Promise<ActionResult> {
  try {
    const session = await requireRole(PROCUREMENT_ROLES);
    const orgId = session.user.orgId;
    if (!orgId) return { ok: false, error: 'No company assigned to your account' };

    const parsed = purchaseOrderInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
    }
    const data = parsed.data;

    const [supplier] = await db
      .select()
      .from(appOrganization)
      .where(
        and(
          eq(appOrganization.id, data.organizationId),
          eq(appOrganization.orgId, orgId),
          eq(appOrganization.isSupplier, true),
        ),
      )
      .limit(1);

    if (!supplier) return { ok: false, error: 'Supplier not found' };

    // Resolve optional contactId; fall back to primary contact, else null
    let resolvedContactId: string | null = data.contactId ?? null;
    if (!resolvedContactId) {
      const primary = await getPrimaryContact(data.organizationId, orgId);
      resolvedContactId = primary?.id ?? null;
    }

    const docDate = new Date(data.docDate);
    const fy = deriveFy(docDate);
    const seq = await allocateDocumentNumber({ orgId, docType: 'purchase_order' });

    const supplierSnapshot = {
      id: supplier.id,
      legalName: supplier.legalName,
      tradeName: supplier.tradeName,
      gstin: supplier.gstin,
      pan: supplier.pan,
      billingAddress: supplier.billingAddress,
    };

    const result = await db.transaction(async (tx) => {
      const [po] = await tx
        .insert(appPurchaseOrder)
        .values({
          orgId,
          docNumber: seq.docNumber,
          fy,
          organizationId: data.organizationId,
          contactId: resolvedContactId,
          supplierSnapshot,
          docDate,
          expectedDeliveryDate: data.expectedDeliveryDate
            ? new Date(data.expectedDeliveryDate)
            : null,
          subtotal: '0',
          cgst: '0',
          sgst: '0',
          igst: '0',
          total: '0',
          status: 'draft',
          notes: data.notes ?? null,
          approvalId: null,
          createdBy: session.user.id,
        })
        .returning({ id: appPurchaseOrder.id, docNumber: appPurchaseOrder.docNumber });

      if (!po) throw new Error('Insert purchase order returned no rows');

      await tx.insert(appPurchaseOrderLine).values(
        data.lines.map((l, idx) => ({
          poId: po.id,
          itemId: l.itemId ?? null,
          description: l.description,
          hsnSac: l.hsnSac,
          qty: String(l.qty),
          unitRate: '0',
          taxableValue: '0',
          gstRate: '0',
          cgstAmount: '0',
          sgstAmount: '0',
          igstAmount: '0',
          lineTotal: '0',
          position: idx + 1,
        })),
      );

      return po;
    });

    revalidatePath('/purchase-orders');

    return { ok: true, id: result.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}

export async function approvePurchaseOrder(id: string): Promise<ActionResult> {
  try {
    const session = await requireRole(ADMIN_ROLES);
    const orgId = session.user.orgId;
    if (!orgId) return { ok: false, error: 'No company assigned to your account' };

    const [po] = await db
      .select({ approvalId: appPurchaseOrder.approvalId })
      .from(appPurchaseOrder)
      .where(and(eq(appPurchaseOrder.id, id), eq(appPurchaseOrder.orgId, orgId)))
      .limit(1);

    if (!po) return { ok: false, error: 'Purchase order not found' };

    await db.transaction(async (tx) => {
      if (po.approvalId) {
        await tx
          .update(appApproval)
          .set({
            decision: 'approved',
            approverId: session.user.id,
            decidedAt: new Date(),
          })
          .where(eq(appApproval.id, po.approvalId));
      }

      await tx
        .update(appPurchaseOrder)
        .set({ status: 'approved', updatedAt: new Date() })
        .where(and(eq(appPurchaseOrder.id, id), eq(appPurchaseOrder.orgId, orgId)));
    });

    revalidatePath('/purchase-orders');
    revalidatePath(`/purchase-orders/${id}`);

    return { ok: true, id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}

export async function rejectPurchaseOrder(id: string, reason: string): Promise<ActionResult> {
  try {
    const session = await requireRole(ADMIN_ROLES);
    const orgId = session.user.orgId;
    if (!orgId) return { ok: false, error: 'No company assigned to your account' };

    const [po] = await db
      .select({ approvalId: appPurchaseOrder.approvalId })
      .from(appPurchaseOrder)
      .where(and(eq(appPurchaseOrder.id, id), eq(appPurchaseOrder.orgId, orgId)))
      .limit(1);

    if (!po) return { ok: false, error: 'Purchase order not found' };

    await db.transaction(async (tx) => {
      if (po.approvalId) {
        await tx
          .update(appApproval)
          .set({
            decision: 'rejected',
            approverId: session.user.id,
            decidedAt: new Date(),
            reason,
          })
          .where(eq(appApproval.id, po.approvalId));
      }
      await tx
        .update(appPurchaseOrder)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(and(eq(appPurchaseOrder.id, id), eq(appPurchaseOrder.orgId, orgId)));
    });

    revalidatePath('/purchase-orders');
    revalidatePath(`/purchase-orders/${id}`);
    revalidatePath('/approvals');
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function cancelPurchaseOrder(id: string): Promise<ActionResult> {
  try {
    const session = await requireRole(PROCUREMENT_ROLES);
    const orgId = session.user.orgId;
    if (!orgId) return { ok: false, error: 'No company assigned to your account' };

    await db
      .update(appPurchaseOrder)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(and(eq(appPurchaseOrder.id, id), eq(appPurchaseOrder.orgId, orgId)));

    revalidatePath('/purchase-orders');
    revalidatePath(`/purchase-orders/${id}`);

    return { ok: true, id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}

/**
 * Email the purchase order (with PDF attached) to the vendor's contact.
 * Recipient = the PO's linked contact email, else the vendor org's primary contact.
 */
export async function sendPoToVendor(id: string): Promise<ActionResult> {
  try {
    const session = await requireRole(PROCUREMENT_ROLES);
    const orgId = session.user.orgId;
    if (!orgId) return { ok: false, error: 'No company assigned to your account' };

    const { generatePoPdf } = await import('@/lib/pdf/generate');
    const result = await generatePoPdf(id, orgId);
    if (!result?.po) return { ok: false, error: 'Purchase order not found' };
    const po = result.po;

    // Resolve recipient email: PO contact → org primary contact
    const { appContact } = await import('@/db/schema');
    let toEmail: string | null = null;
    let contactName: string | null = null;

    if (po.contactId) {
      const [c] = await db
        .select({ email: appContact.email, name: appContact.name })
        .from(appContact)
        .where(eq(appContact.id, po.contactId))
        .limit(1);
      if (c?.email) {
        toEmail = c.email;
        contactName = c.name;
      }
    }
    if (!toEmail) {
      const primary = await getPrimaryContact(po.organizationId, orgId);
      if (primary?.email) {
        toEmail = primary.email;
        contactName = primary.name;
      }
    }

    if (!toEmail) {
      return {
        ok: false,
        error: 'Vendor has no contact email. Add a contact with an email first.',
      };
    }

    const { sendPoApprovalEmail } = await import('@/lib/mailer');
    const sent = await sendPoApprovalEmail({
      to: toEmail,
      poNumber: po.docNumber,
      supplierName: po.supplierName,
      total: Number(po.total),
      docDate: po.docDate,
      expectedDeliveryDate: po.expectedDeliveryDate,
      lines: po.lines.map((l) => ({
        description: l.description,
        hsnSac: l.hsnSac,
        qty: l.qty,
        unitRate: Number(l.unitRate),
        lineTotal: Number(l.lineTotal),
      })),
      notes: po.notes,
      orgName: 'Rapid Circuitry',
      heading: 'Purchase Order',
      pdfBuffer: result.buffer,
      pdfFilename: result.filename.replace(/[/\\]/g, '-'),
    });

    if (!sent.ok) return { ok: false, error: sent.error ?? 'Failed to send email' };

    // Mark as sent if still in draft
    if (po.status === 'draft') {
      await db
        .update(appPurchaseOrder)
        .set({ status: 'sent', updatedAt: new Date() })
        .where(eq(appPurchaseOrder.id, id));
      revalidatePath(`/purchase-orders/${id}`);
    }

    return { ok: true, id, error: `Sent to ${contactName ?? toEmail}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}
