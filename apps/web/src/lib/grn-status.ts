/**
 * Pure goods-receipt (GRN) status logic — no DB, fully unit-testable.
 */

export interface PoLineReceipt {
  /** Ordered quantity on the PO line. */
  ordered: number;
  /** Cumulative quantity received across all GRNs. */
  received: number;
}

/**
 * The PO's status after a receipt: `received` once every line has received at
 * least its ordered quantity, otherwise `partially_received`. An empty PO (no
 * lines) is treated as fully received.
 */
export function poReceiptStatus(lines: PoLineReceipt[]): 'received' | 'partially_received' {
  const allFull = lines.every((l) => l.received >= l.ordered);
  return allFull ? 'received' : 'partially_received';
}

/** Quantity still outstanding on a line — never negative. */
export function outstandingQty(ordered: number, alreadyReceived: number): number {
  return Math.max(0, ordered - alreadyReceived);
}
