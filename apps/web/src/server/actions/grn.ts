'use server';

import { appAuditLog, appPurchaseOrder, appPurchaseOrderLine, appStockMovement } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { outstandingQty, poReceiptStatus } from '@/lib/grn-status';
import { getMainLocationId, postStockMovementTx } from '@/lib/inventory-ledger';
import { PROCUREMENT_ROLES } from '@/lib/roles';
import { type GrnInput, grnInputSchema } from '@/server/schemas/grn';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

type ActionResult = { ok: boolean; error?: string };

export async function createGrn(input: GrnInput): Promise<ActionResult> {
  try {
    const session = await requireRole(PROCUREMENT_ROLES);
    const orgId = session.user.orgId;
    if (!orgId) return { ok: false, error: 'No company assigned to your account' };

    const parsed = grnInputSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
    }
    const data = parsed.data;

    // PO must belong to the caller's org (tenant isolation).
    const [po] = await db
      .select({ id: appPurchaseOrder.id, status: appPurchaseOrder.status })
      .from(appPurchaseOrder)
      .where(and(eq(appPurchaseOrder.id, data.poId), eq(appPurchaseOrder.orgId, orgId)))
      .limit(1);

    if (!po) return { ok: false, error: 'Purchase order not found' };
    if (po.status === 'cancelled') {
      return { ok: false, error: 'Cannot receive against a cancelled PO' };
    }
    if (po.status === 'received') {
      return { ok: false, error: 'PO is already fully received' };
    }
    // Approval is the only admin-gated step on a PO, and receiving goods is what
    // makes it cost money. The new-GRN page already refuses an unapproved PO, but
    // a page check is not a control — this action is callable directly. Without
    // the same precondition here, anyone who can receive goods can post them
    // against a draft PO and skip approval entirely.
    if (po.status !== 'approved' && po.status !== 'partially_received') {
      return { ok: false, error: 'Purchase order must be approved before receiving goods' };
    }

    // Stock is posted into the org's MAIN store when locations exist (migration
    // 0016); otherwise a bare ledger insert keeps on-hand correct without the
    // per-location bin cache.
    const mainLoc = await getMainLocationId(orgId);

    await db.transaction(async (tx) => {
      // Lock every line for this PO before calculating outstanding quantity.
      // Without this, two simultaneous GRNs can both read the same receivedQty
      // and over-receive (or overwrite one another's cumulative total).
      const poLines = await tx
        .select({
          id: appPurchaseOrderLine.id,
          itemId: appPurchaseOrderLine.itemId,
          qty: appPurchaseOrderLine.qty,
          receivedQty: appPurchaseOrderLine.receivedQty,
          unitRate: appPurchaseOrderLine.unitRate,
        })
        .from(appPurchaseOrderLine)
        .where(eq(appPurchaseOrderLine.poId, data.poId))
        .for('update');
      const lineById = new Map(poLines.map((line) => [line.id, line]));

      for (const grnLine of data.lines) {
        const poLine = lineById.get(grnLine.poLineId);
        if (!poLine) throw new Error(`PO line ${grnLine.poLineId} not found`);
        const outstanding = outstandingQty(Number(poLine.qty), Number(poLine.receivedQty));
        if (grnLine.receivedQty > outstanding + 1e-6) {
          throw new Error(
            `Cannot receive ${grnLine.receivedQty} — only ${outstanding} outstanding on that line`,
          );
        }
      }

      const receivedByLine = new Map<string, number>();

      for (const grnLine of data.lines) {
        const poLine = lineById.get(grnLine.poLineId);
        if (!poLine) continue; // already validated above

        const newReceived = Number(poLine.receivedQty) + grnLine.receivedQty;
        receivedByLine.set(poLine.id, newReceived);

        await tx
          .update(appPurchaseOrderLine)
          .set({ receivedQty: newReceived.toFixed(3) })
          .where(eq(appPurchaseOrderLine.id, poLine.id));

        // Move received goods into stock (moving-average at the PO line cost).
        // Free-text lines (no itemId) track receipt only — no stock movement.
        if (poLine.itemId) {
          if (mainLoc) {
            await postStockMovementTx(tx, {
              orgId,
              itemId: poLine.itemId,
              locationId: mainLoc,
              qty: grnLine.receivedQty,
              kind: 'purchase',
              unitCost: Number(poLine.unitRate),
              refType: 'grn',
              refId: data.poId,
              note: `GRN receipt for PO ${data.poId}`,
              createdBy: session.user.id,
            });
          } else {
            await tx.insert(appStockMovement).values({
              orgId,
              itemId: poLine.itemId,
              qty: grnLine.receivedQty.toFixed(3),
              kind: 'purchase',
              unitCost: Number(poLine.unitRate).toFixed(2),
              locationId: null,
              refType: 'grn',
              refId: data.poId,
              note: `GRN receipt for PO ${data.poId}`,
              createdBy: session.user.id,
            });
          }
        }
      }

      // Cumulative received across ALL lines drives the status transition.
      const newStatus = poReceiptStatus(
        poLines.map((l) => ({
          ordered: Number(l.qty),
          received: receivedByLine.get(l.id) ?? Number(l.receivedQty),
        })),
      );

      await tx
        .update(appPurchaseOrder)
        .set({ status: newStatus, updatedAt: new Date() })
        .where(and(eq(appPurchaseOrder.id, data.poId), eq(appPurchaseOrder.orgId, orgId)));

      await tx.insert(appAuditLog).values({
        orgId,
        userId: session.user.id,
        action: 'grn_created',
        entityType: 'app_purchase_order',
        entityId: data.poId,
        metadata: {
          grnDate: data.grnDate,
          notes: data.notes ?? null,
          lines: data.lines,
          newStatus,
        },
      });
    });

    revalidatePath('/purchase-orders');
    revalidatePath(`/purchase-orders/${data.poId}`);
    revalidatePath('/inventory');

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}
