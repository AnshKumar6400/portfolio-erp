import 'server-only';
import {
  appItem,
  appStockBin,
  appStockMovement,
  appVendorBill,
  appVendorBillLine,
  appWarehouse,
} from '@/db/schema';
import { db } from '@/lib/db';
import { toNormalizedKey } from '@/lib/normalize/canonical';
import { and, asc, desc, eq, sql } from 'drizzle-orm';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type StockOnHandRow = {
  itemId: string;
  code: string;
  name: string;
  hsnSac: string;
  onHand: number;
};

export type StockMovementRow = {
  id: string;
  qty: number;
  kind: string;
  unitCost: number | null;
  refType: string | null;
  refId: string | null;
  note: string | null;
  createdBy: string | null;
  createdAt: Date;
};

// ---------------------------------------------------------------------------
// getStockOnHand — per-item SUM(qty) joined to item master
// Returns all items that have at least one movement (inner join).
// Items with net zero still appear because we SUM across all movements.
// ---------------------------------------------------------------------------

export async function getStockOnHand(
  orgId: string,
  locationId?: string,
): Promise<StockOnHandRow[]> {
  const movementJoin = locationId
    ? and(
        eq(appStockMovement.itemId, appItem.id),
        eq(appStockMovement.orgId, orgId),
        eq(appStockMovement.locationId, locationId),
      )
    : and(eq(appStockMovement.itemId, appItem.id), eq(appStockMovement.orgId, orgId));

  const rows = await db
    .select({
      itemId: appItem.id,
      code: appItem.code,
      name: appItem.name,
      hsnSac: appItem.hsnSac,
      onHand: sql<string>`COALESCE(SUM(${appStockMovement.qty}), 0)`,
    })
    .from(appItem)
    .innerJoin(appStockMovement, movementJoin)
    .where(eq(appItem.orgId, orgId))
    .groupBy(appItem.id, appItem.code, appItem.name, appItem.hsnSac)
    .orderBy(appItem.code);

  return rows.map((r) => ({
    itemId: r.itemId,
    code: r.code,
    name: r.name,
    hsnSac: r.hsnSac,
    onHand: Number(r.onHand),
  }));
}

// ---------------------------------------------------------------------------
// listWarehouses — active locations for an org (for transfer + count pickers).
// Best-effort: returns [] before migration 0016.
// ---------------------------------------------------------------------------

export type WarehouseRow = { id: string; code: string; name: string; kind: string };

export async function listWarehouses(orgId: string): Promise<WarehouseRow[]> {
  try {
    const rows = await db
      .select({
        id: appWarehouse.id,
        code: appWarehouse.code,
        name: appWarehouse.name,
        kind: appWarehouse.kind,
      })
      .from(appWarehouse)
      .where(and(eq(appWarehouse.orgId, orgId), eq(appWarehouse.isActive, true)))
      .orderBy(asc(appWarehouse.code));
    return rows;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// getLowStockItems — items whose tracked reorder point is at/above current
// on-hand (from the ledger, the live source of truth). Reorder point null =
// not tracked, excluded.
// ---------------------------------------------------------------------------

export type LowStockRow = {
  itemId: string;
  code: string;
  name: string;
  uom: string;
  onHand: number;
  reorderPoint: number;
  reorderQty: number | null;
};

export async function getLowStockItems(orgId: string): Promise<LowStockRow[]> {
  const rows = await db
    .select({
      itemId: appItem.id,
      code: appItem.code,
      name: appItem.name,
      uom: appItem.uom,
      reorderPoint: appItem.reorderPoint,
      reorderQty: appItem.reorderQty,
      onHand: sql<string>`COALESCE(SUM(${appStockMovement.qty}), 0)`,
    })
    .from(appItem)
    .leftJoin(
      appStockMovement,
      and(eq(appStockMovement.itemId, appItem.id), eq(appStockMovement.orgId, orgId)),
    )
    .where(and(eq(appItem.orgId, orgId), sql`${appItem.reorderPoint} IS NOT NULL`))
    .groupBy(
      appItem.id,
      appItem.code,
      appItem.name,
      appItem.uom,
      appItem.reorderPoint,
      appItem.reorderQty,
    );

  return rows
    .map((r) => ({
      itemId: r.itemId,
      code: r.code,
      name: r.name,
      uom: r.uom,
      onHand: Number(r.onHand),
      reorderPoint: Number(r.reorderPoint),
      reorderQty: r.reorderQty != null ? Number(r.reorderQty) : null,
    }))
    .filter((r) => r.onHand <= r.reorderPoint)
    .sort((a, b) => a.onHand - a.reorderPoint - (b.onHand - b.reorderPoint));
}

// ---------------------------------------------------------------------------
// getItemReorder — an item's reorder settings, for the item-page editor.
// ---------------------------------------------------------------------------

export async function getItemReorder(
  itemId: string,
  orgId: string,
): Promise<{ reorderPoint: number | null; reorderQty: number | null }> {
  const [row] = await db
    .select({ reorderPoint: appItem.reorderPoint, reorderQty: appItem.reorderQty })
    .from(appItem)
    .where(and(eq(appItem.id, itemId), eq(appItem.orgId, orgId)))
    .limit(1);
  return {
    reorderPoint: row?.reorderPoint != null ? Number(row.reorderPoint) : null,
    reorderQty: row?.reorderQty != null ? Number(row.reorderQty) : null,
  };
}

// ---------------------------------------------------------------------------
// getLocationOnHand — per-item on-hand at one location (ledger), for snapshotting
// a cycle count. Only items with non-zero on-hand there are returned.
// ---------------------------------------------------------------------------

export type LocationOnHandRow = { itemId: string; code: string; name: string; onHand: number };

export async function getLocationOnHand(
  orgId: string,
  locationId: string,
): Promise<LocationOnHandRow[]> {
  const rows = await db
    .select({
      itemId: appItem.id,
      code: appItem.code,
      name: appItem.name,
      onHand: sql<string>`COALESCE(SUM(${appStockMovement.qty}), 0)`,
    })
    .from(appItem)
    .innerJoin(
      appStockMovement,
      and(
        eq(appStockMovement.itemId, appItem.id),
        eq(appStockMovement.orgId, orgId),
        eq(appStockMovement.locationId, locationId),
      ),
    )
    .where(eq(appItem.orgId, orgId))
    .groupBy(appItem.id, appItem.code, appItem.name)
    .orderBy(appItem.code);

  return rows
    .map((r) => ({ itemId: r.itemId, code: r.code, name: r.name, onHand: Number(r.onHand) }))
    .filter((r) => r.onHand !== 0);
}

// ---------------------------------------------------------------------------
// getStockByLocation — per-location on-hand for a single item, from the ledger
// (the source of truth). Best-effort: returns [] if the locations table doesn't
// exist yet (pre-migration 0016) so the UI panel simply hides. Movements not yet
// tagged with a location surface under "Unassigned".
// ---------------------------------------------------------------------------

export type StockByLocationRow = {
  locationId: string | null;
  code: string;
  name: string;
  onHand: number;
};

export async function getStockByLocation(
  itemId: string,
  orgId: string,
): Promise<StockByLocationRow[]> {
  try {
    const rows = await db
      .select({
        locationId: appStockMovement.locationId,
        code: appWarehouse.code,
        name: appWarehouse.name,
        onHand: sql<string>`COALESCE(SUM(${appStockMovement.qty}), 0)`,
      })
      .from(appStockMovement)
      .leftJoin(appWarehouse, eq(appWarehouse.id, appStockMovement.locationId))
      .where(and(eq(appStockMovement.itemId, itemId), eq(appStockMovement.orgId, orgId)))
      .groupBy(appStockMovement.locationId, appWarehouse.code, appWarehouse.name);

    return rows
      .map((r) => ({
        locationId: r.locationId,
        code: r.code ?? 'UNASSIGNED',
        name: r.name ?? 'Unassigned',
        onHand: Number(r.onHand),
      }))
      .filter((r) => r.onHand !== 0)
      .sort((a, b) => b.onHand - a.onHand);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// getStockMovements — recent movements for a single item
// ---------------------------------------------------------------------------

export async function getStockMovements(
  itemId: string,
  orgId: string,
): Promise<StockMovementRow[]> {
  const rows = await db
    .select({
      id: appStockMovement.id,
      qty: appStockMovement.qty,
      kind: appStockMovement.kind,
      unitCost: appStockMovement.unitCost,
      refType: appStockMovement.refType,
      refId: appStockMovement.refId,
      note: appStockMovement.note,
      createdBy: appStockMovement.createdBy,
      createdAt: appStockMovement.createdAt,
    })
    .from(appStockMovement)
    .where(and(eq(appStockMovement.itemId, itemId), eq(appStockMovement.orgId, orgId)))
    .orderBy(desc(appStockMovement.createdAt))
    .limit(200);

  return rows.map((r) => ({
    id: r.id,
    qty: Number(r.qty),
    kind: r.kind,
    unitCost: r.unitCost != null ? Number(r.unitCost) : null,
    refType: r.refType,
    refId: r.refId,
    note: r.note,
    createdBy: r.createdBy,
    createdAt: r.createdAt,
  }));
}

// ---------------------------------------------------------------------------
// getBillReceiptComparison — side-by-side of a vendor bill's lines vs the
// inventory item they map to (matched by normalized name). Powers the
// "Update inventory" modal on the vendor-bill detail page.
// ---------------------------------------------------------------------------

export type BillReceiptMatch = {
  itemId: string;
  code: string;
  name: string;
  onHand: number;
};

export type BillReceiptLine = {
  description: string;
  hsnSac: string;
  qty: number;
  unitRate: number;
  /** The inventory item this line maps to, or null when none exists yet. */
  match: BillReceiptMatch | null;
};

export type BillReceiptComparison = {
  /** True once any stock movement has been posted for this bill (idempotency). */
  alreadyReceived: boolean;
  lines: BillReceiptLine[];
};

export async function getBillReceiptComparison(
  billId: string,
  orgId: string,
): Promise<BillReceiptComparison> {
  // Bill lines, org-scoped through the parent bill.
  const lines = await db
    .select({
      description: appVendorBillLine.description,
      hsnSac: appVendorBillLine.hsnSac,
      qty: appVendorBillLine.qty,
      unitRate: appVendorBillLine.unitRate,
      position: appVendorBillLine.position,
    })
    .from(appVendorBillLine)
    .innerJoin(appVendorBill, eq(appVendorBillLine.billId, appVendorBill.id))
    .where(and(eq(appVendorBillLine.billId, billId), eq(appVendorBill.orgId, orgId)))
    .orderBy(appVendorBillLine.position);

  // Has this bill already been received into stock?
  const existing = await db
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

  const result: BillReceiptLine[] = [];
  for (const l of lines) {
    const key = toNormalizedKey(l.description);
    let match: BillReceiptMatch | null = null;
    if (key) {
      const [found] = await db
        .select({ id: appItem.id, code: appItem.code, name: appItem.name })
        .from(appItem)
        .where(and(eq(appItem.orgId, orgId), eq(appItem.normalizedName, key)))
        .limit(1);
      if (found) {
        const [oh] = await db
          .select({ onHand: sql<string>`COALESCE(SUM(${appStockMovement.qty}), 0)` })
          .from(appStockMovement)
          .where(and(eq(appStockMovement.itemId, found.id), eq(appStockMovement.orgId, orgId)));
        match = {
          itemId: found.id,
          code: found.code,
          name: found.name,
          onHand: Number(oh?.onHand ?? 0),
        };
      }
    }
    result.push({
      description: l.description,
      hsnSac: l.hsnSac,
      qty: Number(l.qty),
      unitRate: Number(l.unitRate),
      match,
    });
  }

  return { alreadyReceived: existing.length > 0, lines: result };
}

// ---------------------------------------------------------------------------
// getInventoryValuation — current monetary value of on-hand stock.
//
// Reads the per-(item, location) Bin cache (the moving-average source) and
// rolls it up per item: total on-hand summed across the item's bins, the
// quantity-weighted average unit cost, and value = onHand * avgCost. Sorted by
// value desc. Best-effort: returns an empty result if the Bin/warehouse tables
// don't exist yet (pre-migration 0016) so the page degrades gracefully.
// ---------------------------------------------------------------------------

export type InventoryValuationRow = {
  itemId: string;
  name: string;
  /** Item master code — the SKU-like identifier. */
  code: string;
  /** Most-recently-seen manufacturer part number, when any is recorded. */
  mpn: string | null;
  uom: string;
  onHand: number;
  /** Quantity-weighted moving-average unit cost across the item's bins. */
  avgCost: number;
  /** onHand * avgCost, full precision (round for display only). */
  value: number;
};

export type InventoryValuation = {
  rows: InventoryValuationRow[];
  totalValue: number;
  itemCount: number;
  zeroStockCount: number;
};

const EMPTY_VALUATION: InventoryValuation = {
  rows: [],
  totalValue: 0,
  itemCount: 0,
  zeroStockCount: 0,
};

export async function getInventoryValuation(orgId: string): Promise<InventoryValuation> {
  let bins: {
    itemId: string;
    name: string;
    code: string;
    uom: string;
    mpnRefs: { mpn: string; manufacturer: string | null; seenAt: string }[];
    onHand: string;
    valuationRate: string;
  }[];

  try {
    bins = await db
      .select({
        itemId: appItem.id,
        name: appItem.name,
        code: appItem.code,
        uom: appItem.uom,
        mpnRefs: appItem.mpnRefs,
        onHand: appStockBin.onHand,
        valuationRate: appStockBin.valuationRate,
      })
      .from(appStockBin)
      .innerJoin(appItem, eq(appItem.id, appStockBin.itemId))
      .where(eq(appStockBin.orgId, orgId));
  } catch {
    return EMPTY_VALUATION;
  }

  // Roll bins up per item: sum on-hand and accumulate cost*qty for the
  // quantity-weighted average. Keep full precision; round for display only.
  type Acc = {
    itemId: string;
    name: string;
    code: string;
    mpn: string | null;
    uom: string;
    onHand: number;
    costQty: number;
  };
  const byItem = new Map<string, Acc>();

  for (const b of bins) {
    const qty = Number(b.onHand);
    const rate = Number(b.valuationRate);
    if (Number.isNaN(qty) || Number.isNaN(rate)) continue;

    const lastMpn = b.mpnRefs.at(-1)?.mpn ?? null;
    const acc = byItem.get(b.itemId) ?? {
      itemId: b.itemId,
      name: b.name,
      code: b.code,
      mpn: lastMpn,
      uom: b.uom,
      onHand: 0,
      costQty: 0,
    };
    acc.onHand += qty;
    acc.costQty += qty * rate;
    byItem.set(b.itemId, acc);
  }

  const rows: InventoryValuationRow[] = [];
  let totalValue = 0;
  let zeroStockCount = 0;

  for (const acc of byItem.values()) {
    // Weighted average over positive on-hand; falls back to 0 when net qty is
    // non-positive so a depleted item shows a defined (zero) value.
    const avgCost = acc.onHand > 0 ? acc.costQty / acc.onHand : 0;
    const value = acc.onHand * avgCost;
    if (acc.onHand <= 0) zeroStockCount += 1;
    totalValue += value;
    rows.push({
      itemId: acc.itemId,
      name: acc.name,
      code: acc.code,
      mpn: acc.mpn,
      uom: acc.uom,
      onHand: acc.onHand,
      avgCost,
      value,
    });
  }

  rows.sort((a, b) => b.value - a.value);

  return {
    rows,
    totalValue,
    itemCount: rows.length,
    zeroStockCount,
  };
}
