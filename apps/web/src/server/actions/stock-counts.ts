'use server';

import { appStockBin, appStockCount, appStockCountLine } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { postStockMovementTx } from '@/lib/inventory-ledger';
import { logger } from '@/lib/logger';
import { INTERNAL_ROLES } from '@/lib/roles';
import { getLocationOnHand } from '@/server/queries/inventory';
import { and, asc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const COUNT_ROLES = INTERNAL_ROLES;

// ---------------------------------------------------------------------------
// createStockCount — open a count for a location, snapshotting current on-hand.
// ---------------------------------------------------------------------------

const createSchema = z.object({
  locationId: z.string().uuid('Location is required'),
  note: z.string().max(512).optional(),
});

export async function createStockCount(
  input: z.infer<typeof createSchema>,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole([...COUNT_ROLES]);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
  }
  const { locationId, note } = parsed.data;

  try {
    const snapshot = await getLocationOnHand(orgId, locationId);

    const id = await db.transaction(async (tx) => {
      const [header] = await tx
        .insert(appStockCount)
        .values({
          orgId,
          locationId,
          status: 'counting',
          note: note ?? null,
          createdBy: session.user.id,
        })
        .returning({ id: appStockCount.id });
      if (!header?.id) throw new Error('Count insert returned no id');

      if (snapshot.length > 0) {
        await tx.insert(appStockCountLine).values(
          snapshot.map((s) => ({
            countId: header.id,
            itemId: s.itemId,
            systemQty: s.onHand.toFixed(3),
          })),
        );
      }
      return header.id;
    });

    revalidatePath('/inventory/counts');
    return { ok: true, id };
  } catch (err) {
    logger.error('createStockCount failed', { error: err });
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to start count' };
  }
}

// ---------------------------------------------------------------------------
// submitStockCount — record counted quantities and post variance adjustments
// through the ledger (the source of truth). Only an open ('counting') count.
// ---------------------------------------------------------------------------

const submitSchema = z.object({
  countId: z.string().uuid(),
  lines: z
    .array(z.object({ id: z.string().uuid(), countedQty: z.number() }))
    .min(1, 'Enter at least one count'),
});

export async function submitStockCount(
  input: z.infer<typeof submitSchema>,
): Promise<{ ok: true; adjustments: number } | { ok: false; error: string }> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole([...COUNT_ROLES]);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = submitSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
  }
  const { countId, lines } = parsed.data;
  const countedById = new Map(lines.map((l) => [l.id, l.countedQty]));

  try {
    const adjustments = await db.transaction(async (tx) => {
      const [header] = await tx
        .select()
        .from(appStockCount)
        .where(and(eq(appStockCount.id, countId), eq(appStockCount.orgId, orgId)))
        .for('update')
        .limit(1);
      if (!header) throw new Error('Count not found');
      if (header.status !== 'counting') throw new Error('This count has already been closed');

      const existingLines = await tx
        .select()
        .from(appStockCountLine)
        .where(eq(appStockCountLine.countId, countId));

      // Lock every existing bin in a stable order before reconciling. This
      // makes submitting the same count exactly-once and prevents a movement
      // from landing between the current-balance read and its adjustment.
      const fresh = await tx
        .select({ itemId: appStockBin.itemId, onHand: appStockBin.onHand })
        .from(appStockBin)
        .where(and(eq(appStockBin.orgId, orgId), eq(appStockBin.locationId, header.locationId)))
        .orderBy(asc(appStockBin.itemId))
        .for('update');
      const onHandById = new Map(fresh.map((f) => [f.itemId, Number(f.onHand)]));

      let posted = 0;
      for (const line of existingLines) {
        const counted = countedById.get(line.id);
        if (counted === undefined) continue;

        const currentOnHand = onHandById.get(line.itemId) ?? 0;
        // Round to the qty scale (3dp) so float noise never posts a phantom move.
        const variance = Math.round((counted - currentOnHand) * 1000) / 1000;
        await tx
          .update(appStockCountLine)
          .set({ countedQty: counted.toFixed(3), variance: variance.toFixed(3) })
          .where(eq(appStockCountLine.id, line.id));

        if (variance !== 0) {
          await postStockMovementTx(tx, {
            orgId,
            itemId: line.itemId,
            locationId: header.locationId,
            qty: variance,
            kind: 'adjustment',
            refType: 'stock_count',
            refId: countId,
            note: 'Cycle-count variance',
            createdBy: session.user.id,
          });
          posted += 1;
        }
      }

      await tx
        .update(appStockCount)
        .set({ status: 'submitted', countedBy: session.user.id, countedAt: new Date() })
        .where(eq(appStockCount.id, countId));

      return posted;
    });

    revalidatePath('/inventory');
    revalidatePath('/inventory/counts');
    revalidatePath(`/inventory/counts/${countId}`);
    logger.info('Stock count submitted', { actor: session.user.id, orgId, countId, adjustments });
    return { ok: true, adjustments };
  } catch (err) {
    logger.error('submitStockCount failed', { error: err });
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to submit count' };
  }
}

// ---------------------------------------------------------------------------
// cancelStockCount — discard an open count without posting anything.
// ---------------------------------------------------------------------------

export async function cancelStockCount(
  countId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let session: Awaited<ReturnType<typeof requireRole>>;
  try {
    session = await requireRole([...COUNT_ROLES]);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  try {
    await db
      .update(appStockCount)
      .set({ status: 'cancelled' })
      .where(
        and(
          eq(appStockCount.id, countId),
          eq(appStockCount.orgId, orgId),
          eq(appStockCount.status, 'counting'),
        ),
      );
    revalidatePath('/inventory/counts');
    return { ok: true };
  } catch (err) {
    logger.error('cancelStockCount failed', { error: err });
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to cancel count' };
  }
}
