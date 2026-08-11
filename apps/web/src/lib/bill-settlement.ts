/**
 * Vendor-bill settlement math, shared by createPayment and markBillPaid.
 *
 * A bill is settled by the net cash paid to the vendor PLUS the TDS withheld on
 * its behalf — both count toward the total. Computing status from net-paid alone
 * would strand any bill with TDS at partially_paid forever.
 */

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface BillSettlement {
  /** Cumulative net paid after this payment. */
  newPaid: number;
  /** Cumulative TDS withheld after this payment. */
  newTds: number;
  /** newPaid + newTds — the amount considered settled against the total. */
  settled: number;
  /** 'paid' | 'partially_paid' when the payment moves the bill; 'unchanged' to keep the current status. */
  status: 'paid' | 'partially_paid' | 'unchanged';
  /** True when this payment would settle more than the bill total (caller should reject). */
  overSettled: boolean;
  /** Outstanding amount on the bill BEFORE applying this payment (total - paid - tds). */
  outstandingBefore: number;
}

export function computeBillSettlement(args: {
  total: number;
  currentPaid: number;
  currentTds: number;
  /** Net amount paid to the vendor in this payment. */
  addPaid: number;
  /** TDS withheld in this payment (0 for a plain mark-paid). */
  addTds?: number;
}): BillSettlement {
  const addTds = args.addTds ?? 0;
  const newPaid = round2(args.currentPaid + args.addPaid);
  const newTds = round2(args.currentTds + addTds);
  const settled = round2(newPaid + newTds);
  const overSettled = settled > args.total + 0.01;
  const status: BillSettlement['status'] =
    settled >= args.total - 0.01 ? 'paid' : settled > 0 ? 'partially_paid' : 'unchanged';
  const outstandingBefore = round2(args.total - args.currentPaid - args.currentTds);
  return { newPaid, newTds, settled, status, overSettled, outstandingBefore };
}
