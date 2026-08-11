import { parseGstLedger } from '@/lib/gst-ledger';
import { describe, expect, it } from 'vitest';

// The exact grid the GST portal "Ledger Details" export produces.
const PORTAL_GRID: string[][] = [
  ['Type of Ledger / Register', 'IGST', 'CGST', 'SGST', 'CESS'],
  ['Electronic Cash Ledger', '0.0', '0.0', '0.0', '0.0'],
  ['Electronic Liability Register (Return related)', '0.0', '0.0', '0.0', '0.0'],
  ['Electronic Credit Ledger', '0.0', '0.0', '0.0', '2523.0'],
  ['Electronic Credit Reversal and Re-claimed Statement', '0.0', '0.0', '0.0', '0.0'],
  ['RCM Liability/ITC Statement', '0.0', '0.0', '0.0', '0.0'],
  ['Negative liability statement - Regular Taxpayers', '0.0', '0.0', '0.0', '0.0'],
];

describe('parseGstLedger', () => {
  it('parses the six electronic ledgers from the portal grid', () => {
    const snap = parseGstLedger(PORTAL_GRID);
    expect(snap.balances).toHaveLength(6);
    const credit = snap.balances.find((b) => b.key === 'credit');
    expect(credit?.cess).toBe(2523);
    expect(credit?.total).toBe(2523);
    expect(snap.creditTotal).toBe(2523);
    expect(snap.cashTotal).toBe(0);
    expect(snap.liabilityTotal).toBe(0);
    expect(snap.byHead.cess).toBe(2523);
  });

  it('does not confuse the Credit Reversal row with the Credit Ledger', () => {
    const snap = parseGstLedger(PORTAL_GRID);
    expect(snap.balances.find((b) => b.key === 'credit')?.label).toContain('Credit Ledger');
    expect(snap.balances.find((b) => b.key === 'credit_reversal')).toBeDefined();
  });

  it('is tolerant of reordered tax-head columns', () => {
    const reordered: string[][] = [
      ['Type of Ledger / Register', 'CESS', 'SGST', 'CGST', 'IGST'],
      ['Electronic Credit Ledger', '2523', '0', '0', '0'],
      ['Electronic Cash Ledger', '0', '0', '0', '100'],
    ];
    const snap = parseGstLedger(reordered);
    expect(snap.balances.find((b) => b.key === 'credit')?.cess).toBe(2523);
    expect(snap.balances.find((b) => b.key === 'cash')?.igst).toBe(100);
  });

  it('strips currency formatting and handles blanks', () => {
    const grid: string[][] = [
      ['Type of Ledger / Register', 'IGST', 'CGST', 'SGST', 'CESS'],
      ['Electronic Cash Ledger', '₹1,200.50', '', '0', '0'],
    ];
    const snap = parseGstLedger(grid);
    expect(snap.balances[0]?.igst).toBe(1200.5);
    expect(snap.balances[0]?.cgst).toBe(0);
  });

  it('rejects a sheet that is not a GST ledger export', () => {
    expect(() =>
      parseGstLedger([
        ['Date', 'Amount'],
        ['2026-01-01', '100'],
      ]),
    ).toThrow(/Ledger Details/);
  });
});
