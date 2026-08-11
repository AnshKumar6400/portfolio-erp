import {
  type LedgerEntry,
  binKey,
  nextMovingAverage,
  reduceLedgerToBins,
  round2,
} from '@/lib/inventory-valuation';
import { describe, expect, it } from 'vitest';

describe('nextMovingAverage', () => {
  it('weights the new receipt against existing stock', () => {
    // 10 @ ₹2 + 10 @ ₹4 → 20 @ ₹3
    expect(nextMovingAverage(10, 2, 10, 4)).toBe(3);
  });

  it('returns the receipt cost when starting from empty', () => {
    expect(nextMovingAverage(0, 0, 5, 7)).toBe(7);
  });

  it('resets to the latest cost when the resulting qty is ≤ 0', () => {
    expect(nextMovingAverage(-3, 5, 0, 9)).toBe(9);
  });
});

describe('reduceLedgerToBins', () => {
  it('on-hand always equals the signed sum of quantities', () => {
    const entries: LedgerEntry[] = [
      { itemId: 'a', locationId: 'main', qty: 100, unitCost: 10 },
      { itemId: 'a', locationId: 'main', qty: -30, unitCost: null },
      { itemId: 'a', locationId: 'main', qty: 50, unitCost: 12 },
      { itemId: 'a', locationId: 'main', qty: -20, unitCost: null },
    ];
    const bins = reduceLedgerToBins(entries);
    const sum = entries.reduce((s, e) => s + e.qty, 0);
    expect(bins.get(binKey('a', 'main'))?.onHand).toBe(sum); // 100
  });

  it('keeps the average rate on outbound and re-averages on inbound', () => {
    const entries: LedgerEntry[] = [
      { itemId: 'r', locationId: 'main', qty: 10, unitCost: 2 }, // rate 2
      { itemId: 'r', locationId: 'main', qty: -5, unitCost: null }, // rate stays 2, qty 5
      { itemId: 'r', locationId: 'main', qty: 15, unitCost: 6 }, // (5*2 + 15*6)/20 = 5
    ];
    const bin = reduceLedgerToBins(entries).get(binKey('r', 'main'));
    expect(bin?.onHand).toBe(20);
    expect(bin?.valuationRate).toBe(5);
    expect(bin?.stockValue).toBe(round2(20 * 5));
  });

  it('separates stock by location', () => {
    const entries: LedgerEntry[] = [
      { itemId: 'x', locationId: 'main', qty: 8, unitCost: 1 },
      { itemId: 'x', locationId: 'bench', qty: 3, unitCost: 1 },
    ];
    const bins = reduceLedgerToBins(entries);
    expect(bins.get(binKey('x', 'main'))?.onHand).toBe(8);
    expect(bins.get(binKey('x', 'bench'))?.onHand).toBe(3);
  });

  it('inbound with null cost inherits the current rate', () => {
    const entries: LedgerEntry[] = [
      { itemId: 'c', locationId: 'main', qty: 4, unitCost: 50 }, // rate 50
      { itemId: 'c', locationId: 'main', qty: 4, unitCost: null }, // still 50
    ];
    expect(reduceLedgerToBins(entries).get(binKey('c', 'main'))?.valuationRate).toBe(50);
  });
});
