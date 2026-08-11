import { describe, expect, it } from 'vitest';
import { computeMsmePaymentClock } from '../../src/msme/payment-clock.js';

describe('msme/payment-clock', () => {
  it('within window: not overdue', () => {
    const r = computeMsmePaymentClock({
      acceptanceDateIso: '2026-04-01',
      asOfIso: '2026-05-09',
      invoiceAmount: 100000,
      bankRatePercent: 6.5,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.isOverdue).toBe(false);
      expect(r.value.disallowanceTriggered).toBe(false);
      expect(r.value.interestAccrued).toBe(0);
      expect(r.value.dueDateIso).toBe('2026-05-16');
    }
  });

  it('past 45 days: overdue + disallowance', () => {
    const r = computeMsmePaymentClock({
      acceptanceDateIso: '2026-01-01',
      asOfIso: '2026-05-09',
      invoiceAmount: 100000,
      bankRatePercent: 6.5,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.isOverdue).toBe(true);
      expect(r.value.disallowanceTriggered).toBe(true);
      expect(r.value.interestAccrued).toBeGreaterThan(0);
    }
  });

  it('agreedDays caps at 45', () => {
    const r = computeMsmePaymentClock({
      acceptanceDateIso: '2026-04-01',
      agreedDays: 90,
      asOfIso: '2026-05-25',
      invoiceAmount: 100000,
      bankRatePercent: 6.5,
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.isOverdue).toBe(true);
  });

  it('agreedDays shorter than 45 honored', () => {
    const r = computeMsmePaymentClock({
      acceptanceDateIso: '2026-04-01',
      agreedDays: 15,
      asOfIso: '2026-04-20',
      invoiceAmount: 100000,
      bankRatePercent: 6.5,
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.isOverdue).toBe(true);
  });

  it('rejects invalid acceptance date', () => {
    const r = computeMsmePaymentClock({
      acceptanceDateIso: 'NOT-A-DATE',
      asOfIso: '2026-05-09',
      invoiceAmount: 100000,
      bankRatePercent: 6.5,
    });
    expect(r.ok).toBe(false);
  });

  it('rejects negative invoice amount', () => {
    const r = computeMsmePaymentClock({
      acceptanceDateIso: '2026-04-01',
      asOfIso: '2026-05-09',
      invoiceAmount: -1,
      bankRatePercent: 6.5,
    });
    expect(r.ok).toBe(false);
  });
});
