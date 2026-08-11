'use server';

import { appDelivery, appDeliveryLine } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { INTERNAL_ROLES } from '@/lib/roles';
import { allocateDocumentNumber } from '@/server/document-sequence';
import {
  type CreateDeliveryInput,
  type MarkDeliveredInput,
  createDeliverySchema,
  markDeliveredSchema,
} from '@/server/schemas/deliveries';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

type ActionResult = { ok: boolean; id?: string; error?: string };

export async function createDelivery(input: CreateDeliveryInput): Promise<ActionResult> {
  try {
    const session = await requireRole(INTERNAL_ROLES);
    const orgId = session.user.orgId;
    if (!orgId) return { ok: false, error: 'No company assigned to your account' };

    const parsed = createDeliverySchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
    }
    const data = parsed.data;

    const result = await db.transaction(async (tx) => {
      // Outbound deliveries get a DC doc number; inbound do not
      let docNumber: string | null = null;
      if (data.direction === 'outbound') {
        const seq = await allocateDocumentNumber({ orgId, docType: 'delivery_challan' });
        docNumber = seq.docNumber;
      }

      const [delivery] = await tx
        .insert(appDelivery)
        .values({
          orgId,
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
    const session = await requireRole(INTERNAL_ROLES);
    const orgId = session.user.orgId;
    if (!orgId) return { ok: false, error: 'No company assigned to your account' };

    const [existing] = await db
      .select({ status: appDelivery.status, direction: appDelivery.direction })
      .from(appDelivery)
      .where(and(eq(appDelivery.id, id), eq(appDelivery.orgId, orgId)))
      .limit(1);

    if (!existing) return { ok: false, error: 'Delivery not found' };
    if (existing.status !== 'draft')
      return { ok: false, error: 'Only draft deliveries can be dispatched' };
    if (existing.direction !== 'outbound')
      return { ok: false, error: 'Only outbound deliveries can be dispatched' };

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
    const session = await requireRole(INTERNAL_ROLES);
    const orgId = session.user.orgId;
    if (!orgId) return { ok: false, error: 'No company assigned to your account' };

    const parsed = markDeliveredSchema.safeParse(data);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
    }
    const input = parsed.data;

    const [existing] = await db
      .select({ status: appDelivery.status })
      .from(appDelivery)
      .where(and(eq(appDelivery.id, id), eq(appDelivery.orgId, orgId)))
      .limit(1);

    if (!existing) return { ok: false, error: 'Delivery not found' };
    if (existing.status === 'delivered') return { ok: false, error: 'Already delivered' };
    if (existing.status === 'cancelled')
      return { ok: false, error: 'Cannot deliver a cancelled record' };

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
    const session = await requireRole(INTERNAL_ROLES);
    const orgId = session.user.orgId;
    if (!orgId) return { ok: false, error: 'No company assigned to your account' };

    await db
      .update(appDelivery)
      .set({ challanAttachmentPath, updatedAt: new Date() })
      .where(and(eq(appDelivery.id, id), eq(appDelivery.orgId, orgId)));

    revalidatePath(`/deliveries/${id}`);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function cancelDelivery(id: string): Promise<ActionResult> {
  try {
    const session = await requireRole(INTERNAL_ROLES);
    const orgId = session.user.orgId;
    if (!orgId) return { ok: false, error: 'No company assigned to your account' };

    const [existing] = await db
      .select({ status: appDelivery.status })
      .from(appDelivery)
      .where(and(eq(appDelivery.id, id), eq(appDelivery.orgId, orgId)))
      .limit(1);

    if (!existing) return { ok: false, error: 'Delivery not found' };
    if (existing.status === 'delivered')
      return { ok: false, error: 'Cannot cancel a delivered record' };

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
