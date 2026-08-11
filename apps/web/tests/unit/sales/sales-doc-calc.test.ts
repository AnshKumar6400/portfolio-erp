/**
 * Unit tests for the pure GST calculation helpers in sales-doc-calc.ts.
 *
 * Coverage:
 *   - computeLineGst:
 *     - intra_state → CGST + SGST = half/half of gstRate (50/50 split)
 *     - inter_state → IGST = full gstRate
 *     - export_with_lut and sez → zero-rated; no GST output
 *     - export_with_igst → full IGST as inter-state
 *     - taxable value preservation, line-total summation
 *     - half-paise rounding behaviour
 *     - zero gstRate (nil-rated line) for every pos kind
 *   - computeDocTotals:
 *     - subtotal/cgst/sgst/igst/total summation across lines
 *     - rounding absorption across many lines (paise drift control)
 *     - empty-lines case → all zeros
 *
 * The calc module has zero IO — no DB, no auth, no server-only — so this test
 * runs cleanly under jsdom.
 */

import { type DocLine, computeDocTotals, computeLineGst } from '@/server/sales-doc-calc';
import type { PosKind } from '@/server/schemas/sales-doc';
import { describe, expect, it } from 'vitest';

// ===========================================================================
// Helpers
// ===========================================================================

function approx(actual: number, expected: number, tolerance = 0.005): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

// ===========================================================================
// 1. computeLineGst — intra-state (CGST + SGST)
// ===========================================================================

describe('computeLineGst — intra_state (CGST + SGST 50/50 split)', () => {
  it('18% on ₹100 splits to CGST ₹9 + SGST ₹9; line total ₹118', () => {
    const r = computeLineGst({
      taxableValue: 100,
      gstRate: 18,
      posKind: 'intra_state',
    });
    expect(r.taxableValue).toBe(100);
    expect(r.cgstRate).toBe(9);
    expect(r.sgstRate).toBe(9);
    expect(r.igstRate).toBe(0);
    expect(r.cgstAmount).toBe(9);
    expect(r.sgstAmount).toBe(9);
    expect(r.igstAmount).toBe(0);
    expect(r.lineTotal).toBe(118);
  });

  it('12% on ₹500 splits to CGST ₹30 + SGST ₹30; line total ₹560', () => {
    const r = computeLineGst({
      taxableValue: 500,
      gstRate: 12,
      posKind: 'intra_state',
    });
    expect(r.cgstAmount).toBe(30);
    expect(r.sgstAmount).toBe(30);
    expect(r.igstAmount).toBe(0);
    expect(r.lineTotal).toBe(560);
  });

  it('5% on ₹2000 splits to CGST ₹50 + SGST ₹50; line total ₹2100', () => {
    const r = computeLineGst({
      taxableValue: 2000,
      gstRate: 5,
      posKind: 'intra_state',
    });
    expect(r.cgstAmount).toBe(50);
    expect(r.sgstAmount).toBe(50);
    expect(r.lineTotal).toBe(2100);
  });

  it('28% on ₹10000 splits to CGST ₹1400 + SGST ₹1400; line total ₹12800', () => {
    const r = computeLineGst({
      taxableValue: 10000,
      gstRate: 28,
      posKind: 'intra_state',
    });
    expect(r.cgstAmount).toBe(1400);
    expect(r.sgstAmount).toBe(1400);
    expect(r.lineTotal).toBe(12800);
  });

  it('CGST + SGST always sum to total GST (paise-level invariant)', () => {
    const cases = [
      { taxableValue: 99.99, gstRate: 18 },
      { taxableValue: 333.33, gstRate: 12 },
      { taxableValue: 1234.56, gstRate: 5 },
      { taxableValue: 7890.12, gstRate: 28 },
    ];
    for (const c of cases) {
      const r = computeLineGst({ ...c, posKind: 'intra_state' });
      const totalGst = r.cgstAmount + r.sgstAmount;
      const expectedGst = Math.round(c.taxableValue * c.gstRate) / 100;
      approx(totalGst, expectedGst, 0.02);
    }
  });

  it('CGST and SGST rates are exactly half of gstRate', () => {
    for (const rate of [0, 5, 12, 18, 28]) {
      const r = computeLineGst({
        taxableValue: 100,
        gstRate: rate,
        posKind: 'intra_state',
      });
      expect(r.cgstRate).toBe(rate / 2);
      expect(r.sgstRate).toBe(rate / 2);
    }
  });
});

// ===========================================================================
// 2. computeLineGst — inter-state (IGST)
// ===========================================================================

describe('computeLineGst — inter_state (full IGST)', () => {
  it('18% on ₹100 → IGST ₹18; line total ₹118', () => {
    const r = computeLineGst({
      taxableValue: 100,
      gstRate: 18,
      posKind: 'inter_state',
    });
    expect(r.cgstAmount).toBe(0);
    expect(r.sgstAmount).toBe(0);
    expect(r.cgstRate).toBe(0);
    expect(r.sgstRate).toBe(0);
    expect(r.igstRate).toBe(18);
    expect(r.igstAmount).toBe(18);
    expect(r.lineTotal).toBe(118);
  });

  it('12% on ₹500 → IGST ₹60; line total ₹560', () => {
    const r = computeLineGst({
      taxableValue: 500,
      gstRate: 12,
      posKind: 'inter_state',
    });
    expect(r.igstAmount).toBe(60);
    expect(r.lineTotal).toBe(560);
  });

  it('28% on ₹10000 → IGST ₹2800; line total ₹12800', () => {
    const r = computeLineGst({
      taxableValue: 10000,
      gstRate: 28,
      posKind: 'inter_state',
    });
    expect(r.igstAmount).toBe(2800);
    expect(r.lineTotal).toBe(12800);
  });

  it('intra-state and inter-state of the same line have equal grand totals', () => {
    const a = computeLineGst({
      taxableValue: 1234.56,
      gstRate: 18,
      posKind: 'intra_state',
    });
    const b = computeLineGst({
      taxableValue: 1234.56,
      gstRate: 18,
      posKind: 'inter_state',
    });
    approx(a.lineTotal, b.lineTotal, 0.02);
  });
});

// ===========================================================================
// 3. computeLineGst — zero-rated (export_with_lut, sez)
// ===========================================================================

describe('computeLineGst — zero-rated supply (export_with_lut, sez)', () => {
  it.each(['export_with_lut', 'sez'] as const)('%s yields no GST regardless of slab', (posKind) => {
    const r = computeLineGst({
      taxableValue: 100000,
      gstRate: 28,
      posKind,
    });
    expect(r.cgstAmount).toBe(0);
    expect(r.sgstAmount).toBe(0);
    expect(r.igstAmount).toBe(0);
    expect(r.cgstRate).toBe(0);
    expect(r.sgstRate).toBe(0);
    expect(r.igstRate).toBe(0);
    expect(r.lineTotal).toBe(100000);
  });

  it('export_with_lut preserves the taxable value as the line total', () => {
    const r = computeLineGst({
      taxableValue: 4321.99,
      gstRate: 18,
      posKind: 'export_with_lut',
    });
    expect(r.taxableValue).toBe(4321.99);
    expect(r.lineTotal).toBe(4321.99);
  });

  it('sez with 0% slab still yields zero output', () => {
    const r = computeLineGst({
      taxableValue: 5000,
      gstRate: 0,
      posKind: 'sez',
    });
    expect(r.lineTotal).toBe(5000);
  });
});

// ===========================================================================
// 4. computeLineGst — export_with_igst (full IGST charged)
// ===========================================================================

describe('computeLineGst — export_with_igst (IGST paid, not LUT-exempt)', () => {
  it('18% on ₹100 → IGST ₹18 (same as inter-state)', () => {
    const r = computeLineGst({
      taxableValue: 100,
      gstRate: 18,
      posKind: 'export_with_igst',
    });
    expect(r.cgstAmount).toBe(0);
    expect(r.sgstAmount).toBe(0);
    expect(r.igstAmount).toBe(18);
    expect(r.lineTotal).toBe(118);
  });

  it('28% on ₹100000 → IGST ₹28000', () => {
    const r = computeLineGst({
      taxableValue: 100000,
      gstRate: 28,
      posKind: 'export_with_igst',
    });
    expect(r.igstAmount).toBe(28000);
    expect(r.lineTotal).toBe(128000);
  });
});

// ===========================================================================
// 5. computeLineGst — zero-rate slab on regular pos kinds
// ===========================================================================

describe('computeLineGst — gstRate=0 (nil-rated line)', () => {
  it.each(['intra_state', 'inter_state'] as const)(
    '%s with gstRate=0 → zero GST, line total equals taxable value',
    (posKind) => {
      const r = computeLineGst({
        taxableValue: 1234.56,
        gstRate: 0,
        posKind,
      });
      expect(r.cgstAmount).toBe(0);
      expect(r.sgstAmount).toBe(0);
      expect(r.igstAmount).toBe(0);
      expect(r.lineTotal).toBe(1234.56);
    },
  );
});

// ===========================================================================
// 6. computeLineGst — paise-precision rounding
// ===========================================================================

describe('computeLineGst — paise rounding behaviour', () => {
  it('rounds GST to 2 dp on a ₹99.99 intra-state 18% line', () => {
    const r = computeLineGst({
      taxableValue: 99.99,
      gstRate: 18,
      posKind: 'intra_state',
    });
    const totalGst = r.cgstAmount + r.sgstAmount;
    expect(Number(totalGst.toFixed(2))).toBe(totalGst);
    approx(totalGst, 17.998, 0.011);
  });

  it('rounds IGST to 2 dp on a ₹333.33 inter-state 12% line', () => {
    const r = computeLineGst({
      taxableValue: 333.33,
      gstRate: 12,
      posKind: 'inter_state',
    });
    expect(Number(r.igstAmount.toFixed(2))).toBe(r.igstAmount);
    approx(r.igstAmount, 39.9996, 0.01);
  });

  it('preserves taxable value precision through the calc', () => {
    const r = computeLineGst({
      taxableValue: 1234.567,
      gstRate: 5,
      posKind: 'intra_state',
    });
    expect(r.taxableValue).toBe(1234.567);
  });
});

// ===========================================================================
// 7. computeDocTotals — multi-line aggregates
// ===========================================================================

describe('computeDocTotals — document-level aggregation', () => {
  it('returns all zeros for an empty lines array', () => {
    const totals = computeDocTotals([], 'intra_state');
    expect(totals).toEqual({
      subtotal: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      total: 0,
    });
  });

  it('sums two intra-state lines correctly', () => {
    const lines: DocLine[] = [
      {
        taxableValue: 100,
        cgstAmount: 9,
        sgstAmount: 9,
        igstAmount: 0,
        lineTotal: 118,
      },
      {
        taxableValue: 200,
        cgstAmount: 18,
        sgstAmount: 18,
        igstAmount: 0,
        lineTotal: 236,
      },
    ];
    const totals = computeDocTotals(lines, 'intra_state');
    expect(totals.subtotal).toBe(300);
    expect(totals.cgst).toBe(27);
    expect(totals.sgst).toBe(27);
    expect(totals.igst).toBe(0);
    expect(totals.total).toBe(354);
  });

  it('sums three inter-state lines correctly', () => {
    const lines: DocLine[] = [
      {
        taxableValue: 1000,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 180,
        lineTotal: 1180,
      },
      {
        taxableValue: 2500,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 450,
        lineTotal: 2950,
      },
      {
        taxableValue: 750,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 135,
        lineTotal: 885,
      },
    ];
    const totals = computeDocTotals(lines, 'inter_state');
    expect(totals.subtotal).toBe(4250);
    expect(totals.cgst).toBe(0);
    expect(totals.sgst).toBe(0);
    expect(totals.igst).toBe(765);
    expect(totals.total).toBe(5015);
  });

  it('handles a zero-rate (export) document', () => {
    const lines: DocLine[] = [
      {
        taxableValue: 50000,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        lineTotal: 50000,
      },
    ];
    const totals = computeDocTotals(lines, 'export_with_lut');
    expect(totals.subtotal).toBe(50000);
    expect(totals.cgst).toBe(0);
    expect(totals.sgst).toBe(0);
    expect(totals.igst).toBe(0);
    expect(totals.total).toBe(50000);
  });

  it('absorbs paise drift across many lines (rounding control)', () => {
    const oneThird = 33.33;
    const gst = 5.9994; // 18% of 33.33
    const lineTotal = 39.3294;
    const lines: DocLine[] = Array.from({ length: 6 }, () => ({
      taxableValue: oneThird,
      cgstAmount: gst / 2,
      sgstAmount: gst / 2,
      igstAmount: 0,
      lineTotal,
    }));
    const totals = computeDocTotals(lines, 'intra_state');
    expect(Number(totals.subtotal.toFixed(2))).toBe(totals.subtotal);
    expect(Number(totals.cgst.toFixed(2))).toBe(totals.cgst);
    expect(Number(totals.sgst.toFixed(2))).toBe(totals.sgst);
    expect(Number(totals.total.toFixed(2))).toBe(totals.total);
    approx(totals.subtotal, 199.98, 0.01);
  });

  it('preserves total ≈ subtotal + cgst + sgst + igst within paise', () => {
    const lines: DocLine[] = [
      {
        taxableValue: 1234.56,
        cgstAmount: 111.11,
        sgstAmount: 111.11,
        igstAmount: 0,
        lineTotal: 1456.78,
      },
      {
        taxableValue: 8765.43,
        cgstAmount: 788.89,
        sgstAmount: 788.89,
        igstAmount: 0,
        lineTotal: 10343.21,
      },
    ];
    const totals = computeDocTotals(lines, 'intra_state');
    const reconstructed = totals.subtotal + totals.cgst + totals.sgst + totals.igst;
    approx(reconstructed, totals.total, 0.02);
  });
});

// ===========================================================================
// 8. computeLineGst — pure-function invariants
// ===========================================================================

describe('computeLineGst — purity & immutability', () => {
  it('returns a new object on every invocation', () => {
    const a = computeLineGst({
      taxableValue: 100,
      gstRate: 18,
      posKind: 'intra_state',
    });
    const b = computeLineGst({
      taxableValue: 100,
      gstRate: 18,
      posKind: 'intra_state',
    });
    expect(a).not.toBe(b);
    expect(a).toEqual(b);
  });

  it('does not mutate its input object', () => {
    const input = {
      taxableValue: 500,
      gstRate: 18,
      posKind: 'intra_state' as PosKind,
    };
    const snapshot = { ...input };
    computeLineGst(input);
    expect(input).toEqual(snapshot);
  });
});

// ===========================================================================
// 9. End-to-end calc scenarios
// ===========================================================================

describe('end-to-end document calc — line + doc totals', () => {
  it('intra-state quotation: 2 lines × 18% → CGST/SGST split summed', () => {
    const line1 = computeLineGst({
      taxableValue: 100000,
      gstRate: 18,
      posKind: 'intra_state',
    });
    const line2 = computeLineGst({
      taxableValue: 50000,
      gstRate: 18,
      posKind: 'intra_state',
    });

    const totals = computeDocTotals([line1, line2], 'intra_state');
    expect(totals.subtotal).toBe(150000);
    expect(totals.cgst).toBe(13500);
    expect(totals.sgst).toBe(13500);
    expect(totals.igst).toBe(0);
    expect(totals.total).toBe(177000);
  });

  it('inter-state tax invoice: 2 lines × 12% → IGST', () => {
    const line1 = computeLineGst({
      taxableValue: 80000,
      gstRate: 12,
      posKind: 'inter_state',
    });
    const line2 = computeLineGst({
      taxableValue: 20000,
      gstRate: 12,
      posKind: 'inter_state',
    });

    const totals = computeDocTotals([line1, line2], 'inter_state');
    expect(totals.subtotal).toBe(100000);
    expect(totals.cgst).toBe(0);
    expect(totals.sgst).toBe(0);
    expect(totals.igst).toBe(12000);
    expect(totals.total).toBe(112000);
  });

  it('mixed-rate intra-state doc: 5% + 18% + 28%', () => {
    const lines = [
      computeLineGst({
        taxableValue: 1000,
        gstRate: 5,
        posKind: 'intra_state',
      }),
      computeLineGst({
        taxableValue: 2000,
        gstRate: 18,
        posKind: 'intra_state',
      }),
      computeLineGst({
        taxableValue: 500,
        gstRate: 28,
        posKind: 'intra_state',
      }),
    ];

    const totals = computeDocTotals(lines, 'intra_state');
    expect(totals.subtotal).toBe(3500);
    approx(totals.cgst + totals.sgst, 550, 0.01);
    expect(totals.igst).toBe(0);
    approx(totals.total, 4050, 0.01);
  });

  it('export under LUT: subtotal flows through with zero GST', () => {
    const line = computeLineGst({
      taxableValue: 250000,
      gstRate: 18,
      posKind: 'export_with_lut',
    });
    const totals = computeDocTotals([line], 'export_with_lut');
    expect(totals.subtotal).toBe(250000);
    expect(totals.cgst).toBe(0);
    expect(totals.sgst).toBe(0);
    expect(totals.igst).toBe(0);
    expect(totals.total).toBe(250000);
  });
});
