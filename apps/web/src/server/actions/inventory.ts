'use server';

import { appItem, appStockBin, appStockMovement, appVendorBill, appWarehouse } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { getMainLocationId, postStockMovement, postStockMovementTx } from '@/lib/inventory-ledger';
import { logger } from '@/lib/logger';
import { slugifyCode, toNormalizedKey } from '@/lib/normalize/canonical';
import { INTERNAL_ROLES } from '@/lib/roles';
import { normalizeDescriptions } from '@/server/actions/normalize-descriptions';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Zod schema
// ---------------------------------------------------------------------------

const stockAdjustmentSchema = z.object({
  itemId: z.string().uuid('Item ID must be a UUID'),
  /** Signed qty: positive = stock in, negative = stock out */
  qty: z.number().refine((n) => n !== 0, { message: 'Quantity must be non-zero' }),
  note: z.string().max(512).optional(),
});

type StockAdjustmentInput = z.infer<typeof stockAdjustmentSchema>;

// ---------------------------------------------------------------------------
// Action result type
// ---------------------------------------------------------------------------

type AdjustResult = { ok: true; id: string } | { ok: false; error: string };

// ---------------------------------------------------------------------------
// recordStockAdjustment
// ---------------------------------------------------------------------------

export async function recordStockAdjustment(input: StockAdjustmentInput): Promise<AdjustResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }

  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = stockAdjustmentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
  }

  const { itemId, qty, note } = parsed.data;

  try {
    // Do not allow an item UUID from another tenant to become a movement in
    // this tenant's ledger. The movement table's FK only proves the item
    // exists, not that it belongs to orgId.
    const [item] = await db
      .select({ id: appItem.id })
      .from(appItem)
      .where(and(eq(appItem.id, itemId), eq(appItem.orgId, orgId)))
      .limit(1);
    if (!item) return { ok: false, error: 'Inventory item not found' };

    // Guard: a negative adjustment must not drive the item's on-hand below zero
    // (matches the transfer guard — the ledger should never imply negative stock).
    if (qty < 0) {
      const [cur] = await db
        .select({ onHand: sql<string>`COALESCE(SUM(${appStockMovement.qty}), 0)` })
        .from(appStockMovement)
        .where(and(eq(appStockMovement.orgId, orgId), eq(appStockMovement.itemId, itemId)));
      const onHand = Number(cur?.onHand ?? 0);
      if (onHand + qty < 0) {
        return {
          ok: false,
          error: `Only ${onHand} in stock — cannot reduce by ${Math.abs(qty)}`,
        };
      }
    }

    const locationId = await getMainLocationId(orgId);

    // Route through the ledger helper so the bin cache stays live. Before
    // migration 0016 (no MAIN location) fall back to a bare ledger insert.
    let id: string;
    if (locationId) {
      id = await postStockMovement({
        orgId,
        itemId,
        locationId,
        qty,
        kind: 'adjustment',
        note: note ?? null,
        createdBy: session.user.id,
      });
    } else {
      const [row] = await db
        .insert(appStockMovement)
        .values({
          orgId,
          itemId,
          qty: qty.toFixed(3),
          kind: 'adjustment',
          locationId: null,
          note: note ?? null,
          createdBy: session.user.id,
        })
        .returning({ id: appStockMovement.id });
      if (!row?.id) throw new Error('Insert returned no id');
      id = row.id;
    }

    revalidatePath('/inventory');
    logger.info('Stock adjustment recorded', {
      actor: session.user.id,
      orgId,
      itemId,
      qty,
      movementId: id,
    });

    return { ok: true, id };
  } catch (err) {
    logger.error('recordStockAdjustment failed', { error: err });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to record adjustment',
    };
  }
}

// ---------------------------------------------------------------------------
// transferStock — move qty of an item between two locations as a balanced pair
// of append-only ledger movements (−source, +destination) in one transaction.
// ---------------------------------------------------------------------------

const transferStockSchema = z.object({
  itemId: z.string().uuid('Item ID must be a UUID'),
  fromLocationId: z.string().uuid('Source location is required'),
  toLocationId: z.string().uuid('Destination location is required'),
  qty: z.number().positive('Quantity must be greater than 0'),
  note: z.string().max(512).optional(),
});

export type TransferStockInput = z.infer<typeof transferStockSchema>;

export async function transferStock(
  input: TransferStockInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = transferStockSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
  }
  const { itemId, fromLocationId, toLocationId, qty, note } = parsed.data;
  if (fromLocationId === toLocationId) {
    return { ok: false, error: 'Source and destination must be different locations' };
  }

  try {
    // Both the item and locations must be owned by the caller's org. A UUID
    // foreign key alone is insufficient here: without this guard a caller
    // could create a cross-tenant stock-bin row using another org's location.
    const [item, locations] = await Promise.all([
      db
        .select({ id: appItem.id })
        .from(appItem)
        .where(and(eq(appItem.id, itemId), eq(appItem.orgId, orgId)))
        .limit(1),
      db
        .select({ id: appWarehouse.id })
        .from(appWarehouse)
        .where(
          and(
            eq(appWarehouse.orgId, orgId),
            eq(appWarehouse.isActive, true),
            inArray(appWarehouse.id, [fromLocationId, toLocationId]),
          ),
        ),
    ]);
    if (!item) return { ok: false, error: 'Inventory item not found' };
    if (locations.length !== 2) {
      return { ok: false, error: 'Source or destination location not found' };
    }

    // Guard: never let a transfer drive the source location negative.
    const [src] = await db
      .select({ onHand: sql<string>`COALESCE(SUM(${appStockMovement.qty}), 0)` })
      .from(appStockMovement)
      .where(
        and(
          eq(appStockMovement.orgId, orgId),
          eq(appStockMovement.itemId, itemId),
          eq(appStockMovement.locationId, fromLocationId),
        ),
      );
    if (Number(src?.onHand ?? 0) < qty) {
      return { ok: false, error: 'Insufficient stock at the source location' };
    }

    // Carry the source's moving-average rate onto the inbound leg so value is
    // conserved across the transfer.
    const [bin] = await db
      .select({ rate: appStockBin.valuationRate })
      .from(appStockBin)
      .where(
        and(
          eq(appStockBin.orgId, orgId),
          eq(appStockBin.itemId, itemId),
          eq(appStockBin.locationId, fromLocationId),
        ),
      )
      .limit(1);
    const rate = bin ? Number(bin.rate) : 0;
    const linkId = crypto.randomUUID();

    await db.transaction(async (tx) => {
      await postStockMovementTx(tx, {
        orgId,
        itemId,
        locationId: fromLocationId,
        qty: -qty,
        kind: 'adjustment',
        refType: 'transfer',
        refId: linkId,
        note: note ?? 'Stock transfer (out)',
        createdBy: session.user.id,
      });
      await postStockMovementTx(tx, {
        orgId,
        itemId,
        locationId: toLocationId,
        qty,
        kind: 'adjustment',
        unitCost: rate,
        refType: 'transfer',
        refId: linkId,
        note: note ?? 'Stock transfer (in)',
        createdBy: session.user.id,
      });
    });

    revalidatePath('/inventory');
    revalidatePath(`/inventory/${itemId}`);
    logger.info('Stock transfer posted', { actor: session.user.id, orgId, itemId, qty });
    return { ok: true };
  } catch (err) {
    logger.error('transferStock failed', { error: err });
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to transfer stock' };
  }
}

// ---------------------------------------------------------------------------
// setReorderPoint — edit an item's reorder threshold + suggested reorder qty.
// Pass null to clear (stop tracking low-stock for the item).
// ---------------------------------------------------------------------------

const reorderSchema = z.object({
  itemId: z.string().uuid('Item ID must be a UUID'),
  reorderPoint: z.number().nonnegative().nullable(),
  reorderQty: z.number().nonnegative().nullable(),
});

export type SetReorderInput = z.infer<typeof reorderSchema>;

export async function setReorderPoint(
  input: SetReorderInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = reorderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
  }
  const { itemId, reorderPoint, reorderQty } = parsed.data;

  try {
    await db
      .update(appItem)
      .set({
        reorderPoint: reorderPoint != null ? reorderPoint.toFixed(3) : null,
        reorderQty: reorderQty != null ? reorderQty.toFixed(3) : null,
        updatedAt: new Date(),
      })
      .where(and(eq(appItem.id, itemId), eq(appItem.orgId, orgId)));

    revalidatePath('/inventory');
    revalidatePath(`/inventory/${itemId}`);
    return { ok: true };
  } catch (err) {
    logger.error('setReorderPoint failed', { error: err });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save reorder point',
    };
  }
}

// ---------------------------------------------------------------------------
// receiveBillIntoInventory — post a vendor bill's lines into stock.
// For each selected line: reuse the matched item, or match by normalized name,
// or create a fresh item; then write a 'purchase' stock movement tied to the
// bill. Idempotent per bill — re-posting is refused once movements exist.
// ---------------------------------------------------------------------------

const receiveBillSchema = z.object({
  billId: z.string().uuid('Bill ID must be a UUID'),
  lines: z
    .array(
      z.object({
        /** Pre-matched inventory item, when the line already maps to one. */
        itemId: z.string().uuid().optional(),
        description: z.string().min(1, 'Description is required').max(255),
        hsnSac: z.string().min(1, 'HSN/SAC is required').max(16),
        qty: z.number().positive('Qty must be greater than 0'),
        unitRate: z.number().nonnegative('Unit rate must be ≥ 0'),
      }),
    )
    .min(1, 'Select at least one line to receive'),
});

export type ReceiveBillInput = z.infer<typeof receiveBillSchema>;

type ReceiveResult = { ok: true; received: number } | { ok: false; error: string };

/** Unique global item code from a base slug, appending -2, -3, … on collision. */
async function uniqueItemCode(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  base: string,
): Promise<string> {
  const seed = base || 'item';
  for (let i = 1; i < 100; i++) {
    const candidate = i === 1 ? seed : `${seed}-${i}`;
    const [hit] = await tx
      .select({ id: appItem.id })
      .from(appItem)
      .where(eq(appItem.code, candidate))
      .limit(1);
    if (!hit) return candidate;
  }
  return `${seed}-${Date.now()}`;
}

export async function receiveBillIntoInventory(input: ReceiveBillInput): Promise<ReceiveResult> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }

  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = receiveBillSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
  }
  const { billId, lines } = parsed.data;

  // AI-normalize line descriptions to canonical item names BEFORE matching, so
  // "RES 10K 0402" and "Resistor 10k 0402 SMD" merge into the same item.
  // Best-effort: falls back to raw descriptions if the AI service is unavailable.
  let canonicalNames: string[];
  try {
    const existingNames = await db
      .select({ name: appItem.normalizedName })
      .from(appItem)
      .where(eq(appItem.orgId, orgId))
      .then((rows) => rows.map((r) => r.name).filter((n): n is string => !!n));
    canonicalNames = await normalizeDescriptions(
      lines.map((l) => l.description),
      existingNames,
    );
  } catch {
    canonicalNames = lines.map((l) => l.description);
  }

  const locationId = await getMainLocationId(orgId);

  try {
    const received = await db.transaction(async (tx) => {
      // Bill must exist and belong to the caller's org.
      const [bill] = await tx
        .select({ id: appVendorBill.id })
        .from(appVendorBill)
        .where(and(eq(appVendorBill.id, billId), eq(appVendorBill.orgId, orgId)))
        .limit(1);
      if (!bill) throw new Error('Vendor bill not found');

      // Idempotency: refuse to double-post a bill already received.
      const existing = await tx
        .select({ id: appStockMovement.id })
        .from(appStockMovement)
        .where(
          and(
            eq(appStockMovement.orgId, orgId),
            eq(appStockMovement.refType, 'vendor_bill'),
            eq(appStockMovement.refId, billId),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        throw new Error('This bill has already been received into inventory');
      }

      let count = 0;
      for (const [i, line] of lines.entries()) {
        // AI-normalized canonical name (falls back to raw description)
        const canonicalName = (canonicalNames[i] ?? line.description).trim() || line.description;
        let itemId = line.itemId;

        // Confirm a passed itemId really belongs to this org; otherwise treat as unmatched.
        if (itemId) {
          const [owned] = await tx
            .select({ id: appItem.id })
            .from(appItem)
            .where(and(eq(appItem.id, itemId), eq(appItem.orgId, orgId)))
            .limit(1);
          if (!owned) itemId = undefined;
        }

        // No item yet → match by AI-normalized name, else create one.
        if (!itemId) {
          const key = toNormalizedKey(canonicalName);
          if (key) {
            const [found] = await tx
              .select({ id: appItem.id })
              .from(appItem)
              .where(and(eq(appItem.orgId, orgId), eq(appItem.normalizedName, key)))
              .limit(1);
            if (found) itemId = found.id;
          }
          if (!itemId) {
            const code = await uniqueItemCode(tx, slugifyCode(canonicalName));
            const [created] = await tx
              .insert(appItem)
              .values({
                orgId,
                code,
                name: canonicalName.slice(0, 255),
                normalizedName: key || null,
                type: 'product',
                hsnSac: line.hsnSac.trim() || '00000000',
                defaultRate: line.unitRate.toFixed(2),
                gstRate: '18',
                businessUnit: 'EMS',
                createdBy: session.user.id,
              })
              .returning({ id: appItem.id });
            if (!created?.id) throw new Error('Item insert returned no id');
            itemId = created.id;
          }
        }

        if (locationId) {
          await postStockMovementTx(tx, {
            orgId,
            itemId,
            locationId,
            qty: line.qty,
            kind: 'purchase',
            unitCost: line.unitRate,
            refType: 'vendor_bill',
            refId: billId,
            createdBy: session.user.id,
          });
        } else {
          await tx.insert(appStockMovement).values({
            orgId,
            itemId,
            qty: line.qty.toFixed(3),
            kind: 'purchase',
            unitCost: line.unitRate.toFixed(2),
            locationId: null,
            refType: 'vendor_bill',
            refId: billId,
            createdBy: session.user.id,
          });
        }
        count++;
      }
      return count;
    });

    revalidatePath('/inventory');
    revalidatePath(`/vendor-bills/${billId}`);
    logger.info('Vendor bill received into inventory', {
      actor: session.user.id,
      orgId,
      billId,
      received,
    });
    return { ok: true, received };
  } catch (err) {
    logger.error('receiveBillIntoInventory failed', { error: err });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to receive bill into inventory',
    };
  }
}
