import 'server-only';

import { appStockBin, appStockMovement, appStockReservation, appWarehouse } from '@/db/schema';
import { db } from '@/lib/db';
import {
  type LedgerEntry,
  nextMovingAverage,
  reduceLedgerToBins,
  round2,
} from '@/lib/inventory-valuation';
import { and, asc, eq } from 'drizzle-orm';

/**
 * Inventory Phase 0 — ledger write path + Bin cache maintenance.
 *
 * NOTE (rollout): these helpers depend on the `app_warehouse` / `app_stock_bin`
 * tables and the `location_id` column created by migration 0016. They are NOT
 * yet wired into the live movement creators (adjustment / import / bill
 * receipt) — that happens in Phase 0 slice 2, after the migration is applied
 * and verified in production. Until then the ledger remains the source of truth
 * and `rebuildBins` can (re)materialize the cache on demand.
 */

export type StockMovementKind = 'purchase' | 'sale' | 'adjustment' | 'opening' | 'build_consume';

export interface PostMovementInput {
  orgId: string;
  itemId: string;
  locationId: string;
  /** Signed quantity: +in / −out. */
  qty: number;
  kind: StockMovementKind;
  unitCost?: number | null;
  refType?: string | null;
  refId?: string | null;
  note?: string | null;
  createdBy?: string | null;
}

/** Transaction handle compatible with both `db` and a `db.transaction` callback arg. */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Append one immutable ledger row AND update its denormalized bin, using the
 * provided transaction. Use this when several movements must commit atomically
 * (e.g. a stock transfer's two legs). The ledger is the truth; the bin is the
 * fast read cache, always rebuildable from the ledger.
 */
export async function postStockMovementTx(tx: Tx, input: PostMovementInput): Promise<string> {
  // Ensure a row exists, then lock it before reading its moving-average state.
  // A plain read/update loses movements when two requests hit the same bin.
  await tx
    .insert(appStockBin)
    .values({ orgId: input.orgId, itemId: input.itemId, locationId: input.locationId })
    .onConflictDoNothing();
  const [bin] = await tx
    .select()
    .from(appStockBin)
    .where(
      and(
        eq(appStockBin.orgId, input.orgId),
        eq(appStockBin.itemId, input.itemId),
        eq(appStockBin.locationId, input.locationId),
      ),
    )
    .for('update')
    .limit(1);
  if (!bin) throw new Error('Unable to lock stock bin');

  const prevQty = Number(bin.onHand);
  const prevRate = Number(bin.valuationRate);
  const rate =
    input.qty > 0
      ? nextMovingAverage(prevQty, prevRate, input.qty, input.unitCost ?? prevRate)
      : prevRate;
  const onHand = prevQty + input.qty;
  const stockValue = round2(onHand * rate);

  const [moved] = await tx
    .insert(appStockMovement)
    .values({
      orgId: input.orgId,
      itemId: input.itemId,
      locationId: input.locationId,
      qty: String(input.qty),
      kind: input.kind,
      unitCost: input.unitCost != null ? String(input.unitCost) : null,
      refType: input.refType ?? null,
      refId: input.refId ?? null,
      note: input.note ?? null,
      createdBy: input.createdBy ?? null,
    })
    .returning({ id: appStockMovement.id });
  if (!moved?.id) throw new Error('Stock movement insert returned no id');

  await tx
    .update(appStockBin)
    .set({
      onHand: String(onHand),
      valuationRate: String(rate),
      stockValue: String(stockValue),
      updatedAt: new Date(),
    })
    .where(eq(appStockBin.id, bin.id));

  return moved.id;
}

/**
 * Append one immutable ledger row AND update the denormalized bin in its own
 * transaction (moving-average on inbound). Returns the new movement id.
 */
export async function postStockMovement(input: PostMovementInput): Promise<string> {
  return db.transaction((tx) => postStockMovementTx(tx, input));
}

/**
 * Recompute every bin for an org from the ledger (the drift-recovery / backfill
 * path). Replaces the org's bins atomically.
 */
export async function rebuildBins(orgId: string): Promise<number> {
  const rows = await db
    .select({
      itemId: appStockMovement.itemId,
      locationId: appStockMovement.locationId,
      qty: appStockMovement.qty,
      unitCost: appStockMovement.unitCost,
    })
    .from(appStockMovement)
    .where(eq(appStockMovement.orgId, orgId))
    .orderBy(asc(appStockMovement.createdAt));

  const entries: LedgerEntry[] = rows
    .filter((r) => r.locationId != null)
    .map((r) => ({
      itemId: r.itemId,
      locationId: r.locationId as string,
      qty: Number(r.qty),
      unitCost: r.unitCost != null ? Number(r.unitCost) : null,
    }));

  const bins = reduceLedgerToBins(entries);

  // Rebuild `reserved` too — it's the Σ of active reservations per
  // (item, location), and (unlike on-hand) is not derivable from the movement
  // ledger, so a plain bin rebuild would otherwise zero it out.
  const reservations = await db
    .select({
      itemId: appStockReservation.itemId,
      locationId: appStockReservation.locationId,
      qty: appStockReservation.qty,
    })
    .from(appStockReservation)
    .where(and(eq(appStockReservation.orgId, orgId), eq(appStockReservation.status, 'active')));

  const reservedByKey = new Map<string, number>();
  for (const r of reservations) {
    if (!r.locationId) continue;
    const key = `${r.itemId}::${r.locationId}`;
    reservedByKey.set(key, (reservedByKey.get(key) ?? 0) + Number(r.qty));
  }

  // A bin can exist for stock alone, reservations alone, or both.
  const keys = new Set<string>([...bins.keys(), ...reservedByKey.keys()]);

  await db.transaction(async (tx) => {
    await tx.delete(appStockBin).where(eq(appStockBin.orgId, orgId));
    for (const key of keys) {
      const [itemId, locationId] = key.split('::') as [string, string];
      const state = bins.get(key) ?? { onHand: 0, valuationRate: 0, stockValue: 0 };
      await tx.insert(appStockBin).values({
        orgId,
        itemId,
        locationId,
        onHand: String(state.onHand),
        reserved: String(reservedByKey.get(key) ?? 0),
        valuationRate: String(state.valuationRate),
        stockValue: String(state.stockValue),
      });
    }
  });

  return keys.size;
}

// Successful resolutions are cached for the process lifetime; a null (table or
// row missing — e.g. before migration 0016) is NOT cached, so it retries.
const mainLocationCache = new Map<string, string>();

/**
 * Best-effort resolver for an org's MAIN store id. Returns null (never throws)
 * if the locations table doesn't exist yet or there's no MAIN row, so callers
 * can tag movements with the location when available and fall back to null
 * (today's behaviour) otherwise.
 */
export async function getMainLocationId(orgId: string): Promise<string | null> {
  const cached = mainLocationCache.get(orgId);
  if (cached) return cached;
  try {
    const [row] = await db
      .select({ id: appWarehouse.id })
      .from(appWarehouse)
      .where(and(eq(appWarehouse.orgId, orgId), eq(appWarehouse.code, 'MAIN')))
      .limit(1);
    if (row?.id) {
      mainLocationCache.set(orgId, row.id);
      return row.id;
    }
    return null;
  } catch {
    return null;
  }
}
