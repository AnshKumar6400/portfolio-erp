import { computeBillSettlement, round2 } from '@/lib/bill-settlement';
import { describe, expect, it } from 'vitest';

describe('computeBillSettlement', () => {
  it('marks a no-TDS bill paid when the net covers the total', () => {
    const s = computeBillSettlement({
      total: 1000,
      currentPaid: 0,
      currentTds: 0,
      addPaid: 1000,
    });
    expect(s.newPaid).toBe(1000);
    expect(s.newTds).toBe(0);
    expect(s.settled).toBe(1000);
    expect(s.status).toBe('paid');
    expect(s.overSettled).toBe(false);
  });

  it('reaches paid when net + TDS withheld covers the total (the TDS bug)', () => {
    // ₹1000 bill under 194J (10%): vendor gets ₹900 net, ₹100 withheld as TDS.
    // Net alone (900) is < 1000 — counting only net would strand it forever.
    const s = computeBillSettlement({
      total: 1000,
      currentPaid: 0,
      currentTds: 0,
      addPaid: 900,
      addTds: 100,
    });
    expect(s.newPaid).toBe(900);
    expect(s.newTds).toBe(100);
    expect(s.settled).toBe(1000);
    expect(s.status).toBe('paid');
  });

  it('is partially_paid when the payment is short of the total', () => {
    const s = computeBillSettlement({
      total: 1000,
      currentPaid: 0,
      currentTds: 0,
      addPaid: 400,
    });
    expect(s.status).toBe('partially_paid');
    expect(s.settled).toBe(400);
  });

  it('accumulates across successive part-payments to reach paid', () => {
    const first = computeBillSettlement({
      total: 1000,
      currentPaid: 0,
      currentTds: 0,
      addPaid: 540,
      addTds: 60,
    });
    expect(first.status).toBe('partially_paid');
    expect(first.settled).toBe(600);

    const second = computeBillSettlement({
      total: 1000,
      currentPaid: first.newPaid,
      currentTds: first.newTds,
      addPaid: 360,
      addTds: 40,
    });
    expect(second.newPaid).toBe(900);
    expect(second.newTds).toBe(100);
    expect(second.status).toBe('paid');
  });

  it('flags over-settlement and reports the outstanding before the payment', () => {
    const s = computeBillSettlement({
      total: 1000,
      currentPaid: 700,
      currentTds: 100,
      addPaid: 500,
    });
    expect(s.overSettled).toBe(true);
    expect(s.outstandingBefore).toBe(200); // 1000 - 700 - 100
  });

  it("keeps the current status ('unchanged') when nothing is paid", () => {
    const s = computeBillSettlement({
      total: 1000,
      currentPaid: 0,
      currentTds: 0,
      addPaid: 0,
    });
    expect(s.status).toBe('unchanged');
    expect(s.settled).toBe(0);
  });

  it('tolerates ₹0.01 rounding slack at the paid boundary', () => {
    const s = computeBillSettlement({
      total: 1000,
      currentPaid: 0,
      currentTds: 0,
      addPaid: 999.995,
    });
    expect(s.status).toBe('paid'); // within total - 0.01
    expect(s.overSettled).toBe(false); // within total + 0.01
  });
});

describe('round2', () => {
  it('rounds to two decimals', () => {
    expect(round2(1.234)).toBe(1.23);
    expect(round2(1.235)).toBe(1.24);
    expect(round2(900 + 0.1 + 0.2)).toBe(900.3); // clears binary-float drift
  });
});
