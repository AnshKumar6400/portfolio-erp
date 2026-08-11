import { outstandingQty, poReceiptStatus } from '@/lib/grn-status';
import { describe, expect, it } from 'vitest';

describe('poReceiptStatus', () => {
  it('is received when every line is fully received', () => {
    expect(
      poReceiptStatus([
        { ordered: 10, received: 10 },
        { ordered: 5, received: 5 },
      ]),
    ).toBe('received');
  });

  it('is partially_received when any line is short', () => {
    expect(
      poReceiptStatus([
        { ordered: 10, received: 10 },
        { ordered: 5, received: 3 },
      ]),
    ).toBe('partially_received');
  });

  it('is received when over-received (received > ordered)', () => {
    expect(poReceiptStatus([{ ordered: 10, received: 12 }])).toBe('received');
  });

  it('treats an empty PO as received', () => {
    expect(poReceiptStatus([])).toBe('received');
  });

  it('is partially_received when nothing has been received yet', () => {
    expect(poReceiptStatus([{ ordered: 10, received: 0 }])).toBe('partially_received');
  });
});

describe('outstandingQty', () => {
  it('returns the remaining quantity', () => {
    expect(outstandingQty(10, 3)).toBe(7);
  });

  it('never goes negative when over-received', () => {
    expect(outstandingQty(10, 12)).toBe(0);
  });

  it('returns the full quantity when nothing received', () => {
    expect(outstandingQty(10, 0)).toBe(10);
  });
});
