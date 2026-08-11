'use server';

import 'server-only';
import { appAuditLog, appOrganization, appPayment, appVendorBill } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { computeBillSettlement, round2 } from '@/lib/bill-settlement';
import { db } from '@/lib/db';
import { ADMIN_ROLES } from '@/lib/roles';
import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

// ---------------------------------------------------------------------------
// TDS rates (Indian IT Act)
// ---------------------------------------------------------------------------

const TDS_RATES: Record<string, number> = {
  '194C': 2,
  '194J': 10,
  '194Q': 0.1,
  '194I': 10,
  '194H': 5,
  '194O': 1,
  none: 0,
};

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const paymentInputSchema = z.object({
  vendorBillId: z.string().uuid().optional().or(z.literal('')),
  organizationId: z.string().uuid('Supplier (organization) is required'),
  paymentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Payment date must be YYYY-MM-DD')
    .refine((value) => {
      const [year = 0, month = 0, day = 0] = value.split('-').map(Number);
      const date = new Date(Date.UTC(year, month - 1, day));
      return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
      );
    }, 'Payment date must be a real calendar date'),
  grossAmount: z.coerce.number().positive('Amount must be greater than 0'),
  paymentMode: z.enum(['bank_transfer', 'cheque', 'upi', 'cash']),
  referenceNumber: z.string().trim().max(64).optional().or(z.literal('')),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
});

export type PaymentInput = z.infer<typeof paymentInputSchema>;
type VendorBillStatus = typeof appVendorBill.$inferInsert.status;

export type CreatePaymentResult =
  | { ok: true; id: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };

// ---------------------------------------------------------------------------
// createPayment
// ---------------------------------------------------------------------------

export async function createPayment(input: PaymentInput): Promise<CreatePaymentResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(ADMIN_ROLES);
  } catch {
    return { ok: false, error: 'You do not have permission to record payments' };
  }

  const orgId = session.user.orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = paymentInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.errors[0]?.message ?? 'Validation failed',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const data = parsed.data;
  const vendorBillId = data.vendorBillId && data.vendorBillId !== '' ? data.vendorBillId : null;

  try {
    // Look up supplier organization's defaultTdsSection
    const [supplier] = await db
      .select({ defaultTdsSection: appOrganization.defaultTdsSection })
      .from(appOrganization)
      .where(and(eq(appOrganization.id, data.organizationId), eq(appOrganization.orgId, orgId)))
      .limit(1);

    if (!supplier) {
      return { ok: false, error: 'Supplier not found' };
    }

    const section = supplier.defaultTdsSection;
    const rate = TDS_RATES[section] ?? 0;
    const tdsAmount = round2((data.grossAmount * rate) / 100);
    const netAmount = round2(data.grossAmount - tdsAmount);

    const paymentId = await db.transaction(async (tx) => {
      // Insert payment record
      const [paymentRow] = await tx
        .insert(appPayment)
        .values({
          orgId,
          paymentDate: new Date(data.paymentDate),
          paymentMode: data.paymentMode,
          referenceNumber:
            data.referenceNumber && data.referenceNumber !== '' ? data.referenceNumber : null,
          vendorBillId,
          organizationId: data.organizationId,
          grossAmount: data.grossAmount.toFixed(2),
          tdsSection: section,
          tdsRate: rate.toFixed(2),
          tdsAmount: tdsAmount.toFixed(2),
          netAmount: netAmount.toFixed(2),
          notes: data.notes && data.notes !== '' ? data.notes : null,
          createdBy: session.user.id,
        })
        .returning({ id: appPayment.id });

      const id = paymentRow?.id;
      if (!id) throw new Error('Failed to insert payment');

      // Update vendor bill if linked
      if (vendorBillId) {
        // Lock the bill before calculating its balance. Without this, two
        // simultaneous partial-payment submissions can both pass the balance
        // check and over-settle the same vendor bill.
        const lockedBills = await tx.execute(sql`
          SELECT total, paid_amount, tds_amount, status, organization_id
          FROM app_vendor_bill
          WHERE id = ${vendorBillId} AND org_id = ${orgId}
          FOR UPDATE
        `);
        const bill = lockedBills.rows[0] as
          | {
              total: string | number;
              paid_amount: string | number;
              tds_amount: string | number;
              status: string;
              organization_id: string;
            }
          | undefined;

        if (!bill) throw new Error('Vendor bill not found');
        if (bill.organization_id !== data.organizationId) {
          throw new Error('Vendor bill does not belong to the selected supplier');
        }
        const s = computeBillSettlement({
          total: Number(bill.total),
          currentPaid: Number(bill.paid_amount),
          currentTds: Number(bill.tds_amount),
          addPaid: netAmount,
          addTds: tdsAmount,
        });
        if (s.overSettled) {
          throw new Error(
            `Payment exceeds the bill's outstanding amount (₹${s.outstandingBefore} left)`,
          );
        }
        const nextStatus = s.status === 'unchanged' ? bill.status : s.status;

        await tx
          .update(appVendorBill)
          .set({
            paidAmount: s.newPaid.toFixed(2),
            tdsAmount: s.newTds.toFixed(2),
            status: nextStatus as VendorBillStatus,
            updatedAt: new Date(),
          })
          .where(eq(appVendorBill.id, vendorBillId));
      }

      // Write audit log
      await tx.insert(appAuditLog).values({
        orgId,
        userId: session.user.id,
        action: 'payment.created',
        entityType: 'payment',
        entityId: id,
        metadata: {
          organizationId: data.organizationId,
          vendorBillId,
          grossAmount: data.grossAmount,
          tdsSection: section,
          tdsRate: rate,
          tdsAmount,
          netAmount,
          paymentMode: data.paymentMode,
        },
      });

      return id;
    });

    revalidatePath('/payments');
    revalidatePath('/vendor-bills');

    return { ok: true, id: paymentId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to record payment',
    };
  }
}
