import { describe, expect, it } from 'vitest';
import { computeTds } from '../../src/tds/compute.js';

describe('tds/compute', () => {
  it('194C individual 1% above threshold', () => {
    const r = computeTds({
      section: '194C',
      paymentAmount: 50000,
      deducteeKind: 'INDIVIDUAL_HUF',
      panAvailable: true,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.rateApplied).toBe(1);
      expect(r.value.tdsAmount).toBe(500);
      expect(r.value.netPayable).toBe(49500);
    }
  });

  it('194C other 2% above threshold', () => {
    const r = computeTds({
      section: '194C',
      paymentAmount: 50000,
      deducteeKind: 'OTHER',
      panAvailable: true,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.rateApplied).toBe(2);
      expect(r.value.tdsAmount).toBe(1000);
    }
  });

  it('194J professional 10%', () => {
    const r = computeTds({
      section: '194J',
      paymentAmount: 100000,
      deducteeKind: 'INDIVIDUAL_HUF',
      panAvailable: true,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.rateApplied).toBe(10);
      expect(r.value.tdsAmount).toBe(10000);
    }
  });

  it('194Q goods 0.1% above threshold', () => {
    const r = computeTds({
      section: '194Q',
      paymentAmount: 100000,
      aggregatePaidThisFy: 6000000,
      deducteeKind: 'OTHER',
      panAvailable: true,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.rateApplied).toBe(0.1);
      expect(r.value.tdsAmount).toBe(100);
    }
  });

  it('PAN missing -> 20% floor (s.206AA)', () => {
    const r = computeTds({
      section: '194C',
      paymentAmount: 50000,
      deducteeKind: 'INDIVIDUAL_HUF',
      panAvailable: false,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.rateApplied).toBe(20);
      expect(r.value.tdsAmount).toBe(10000);
    }
  });

  it('below threshold -> no TDS', () => {
    const r = computeTds({
      section: '194C',
      paymentAmount: 25000,
      deducteeKind: 'INDIVIDUAL_HUF',
      panAvailable: true,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.tdsAmount).toBe(0);
      expect(r.value.thresholdHit).toBe(false);
    }
  });

  it('lower-deduction certificate overrides section rate', () => {
    const r = computeTds({
      section: '194J',
      paymentAmount: 100000,
      deducteeKind: 'INDIVIDUAL_HUF',
      panAvailable: true,
      hasLowerDeductionCert: true,
      lowerCertRate: 2,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.rateApplied).toBe(2);
      expect(r.value.tdsAmount).toBe(2000);
    }
  });

  it('rejects unknown section', () => {
    const r = computeTds({
      section: '999X',
      paymentAmount: 1000,
      deducteeKind: 'INDIVIDUAL_HUF',
      panAvailable: true,
    });
    expect(r.ok).toBe(false);
  });

  it('rejects negative payment', () => {
    const r = computeTds({
      section: '194C',
      paymentAmount: -100,
      deducteeKind: 'INDIVIDUAL_HUF',
      panAvailable: true,
    });
    expect(r.ok).toBe(false);
  });

  it('194Q below aggregate threshold -> no TDS', () => {
    const r = computeTds({
      section: '194Q',
      paymentAmount: 10000,
      aggregatePaidThisFy: 100000,
      deducteeKind: 'OTHER',
      panAvailable: true,
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.tdsAmount).toBe(0);
  });
});
