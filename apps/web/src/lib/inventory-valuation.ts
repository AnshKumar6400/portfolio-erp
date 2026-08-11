/**
 * Pure inventory valuation logic — no DB, no server-only, fully unit-testable.
 * The canonical balance computation behind the Bin cache (Phase 0).
 */

export interface LedgerEntry {
  itemId: string;
  locationId: string;
  /** Signed quantity: +in / −out. */
  qty: number;
  /** Unit cost for inbound movements; null falls back to the current rate. */
  unitCost: number | null;
}

export interface BinState {
  onHand: number;
  valuationRate: number;
  stockValue: number;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Moving-average unit rate after receiving `inQty` at `inCost` on top of an
 * existing `prevQty` at `prevRate`. When the resulting quantity is ≤ 0 the
 * average is undefined, so we reset to the most recent cost.
 */
export function nextMovingAverage(
  prevQty: number,
  prevRate: number,
  inQty: number,
  inCost: number,
): number {
  const totalQty = prevQty + inQty;
  if (totalQty <= 0) return inCost;
  return (prevQty * prevRate + inQty * inCost) / totalQty;
}

export function binKey(itemId: string, locationId: string): string {
  return `${itemId}::${locationId}`;
}

/**
 * Replay a chronologically-ordered ledger into per-(item, location) bin states.
 * Inbound updates the moving-average rate; outbound keeps the rate. This is the
 * single source of truth that `rebuildBins` materializes and `postStockMovement`
 * maintains incrementally.
 */
export function reduceLedgerToBins(entries: LedgerEntry[]): Map<string, BinState> {
  const bins = new Map<string, BinState>();
  for (const e of entries) {
    const key = binKey(e.itemId, e.locationId);
    const cur = bins.get(key) ?? { onHand: 0, valuationRate: 0, stockValue: 0 };
    if (e.qty > 0) {
      const inCost = e.unitCost ?? cur.valuationRate;
      cur.valuationRate = nextMovingAverage(cur.onHand, cur.valuationRate, e.qty, inCost);
    }
    cur.onHand += e.qty;
    cur.stockValue = round2(cur.onHand * cur.valuationRate);
    bins.set(key, cur);
  }
  return bins;
}
