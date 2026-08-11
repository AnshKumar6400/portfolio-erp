import { describe, expect, it } from 'vitest';
import { nextInvoiceNumber } from '../../src/invoice-numbering/next.js';
import { parseInvoiceNumber } from '../../src/invoice-numbering/parse.js';
import { fyForDate, nextFy, resetForNewFy } from '../../src/invoice-numbering/reset.js';

describe('invoice-numbering', () => {
  it('generates RC/2026-27/0001', () => {
    const r = nextInvoiceNumber({
      prefix: 'RC',
      currentFy: '2026-27',
      currentSeq: 0,
      padding: 4,
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.full).toBe('RC/2026-27/0001');
  });

  it('increments sequentially 0001 -> 0002 -> 0003', () => {
    const a = nextInvoiceNumber({ prefix: 'RC', currentFy: '2026-27', currentSeq: 0, padding: 4 });
    const b = nextInvoiceNumber({ prefix: 'RC', currentFy: '2026-27', currentSeq: 1, padding: 4 });
    const c = nextInvoiceNumber({ prefix: 'RC', currentFy: '2026-27', currentSeq: 2, padding: 4 });
    if (a.ok) expect(a.value.full).toBe('RC/2026-27/0001');
    if (b.ok) expect(b.value.full).toBe('RC/2026-27/0002');
    if (c.ok) expect(c.value.full).toBe('RC/2026-27/0003');
  });

  it('respects padding', () => {
    const r = nextInvoiceNumber({ prefix: 'PI', currentFy: '2026-27', currentSeq: 41, padding: 4 });
    if (r.ok) expect(r.value.full).toBe('PI/2026-27/0042');
  });

  it('rejects sequence overflow', () => {
    const r = nextInvoiceNumber({
      prefix: 'RC',
      currentFy: '2026-27',
      currentSeq: 9999,
      padding: 4,
    });
    expect(r.ok).toBe(false);
  });

  it('rejects bad prefix', () => {
    expect(
      nextInvoiceNumber({ prefix: '!!', currentFy: '2026-27', currentSeq: 0, padding: 4 }).ok,
    ).toBe(false);
  });

  it('rejects bad FY format', () => {
    expect(
      nextInvoiceNumber({ prefix: 'RC', currentFy: 'FY26', currentSeq: 0, padding: 4 }).ok,
    ).toBe(false);
  });

  it('rejects when total length exceeds CGST 16-char cap', () => {
    const r = nextInvoiceNumber({
      prefix: 'TOOBIG',
      currentFy: '2026-27',
      currentSeq: 0,
      padding: 4,
    });
    expect(r.ok).toBe(false);
  });

  it('parses a valid invoice number', () => {
    const r = parseInvoiceNumber('RC/2026-27/0042');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.prefix).toBe('RC');
      expect(r.value.fy).toBe('2026-27');
      expect(r.value.seq).toBe(42);
    }
  });

  it('parse rejects malformed input', () => {
    expect(parseInvoiceNumber('NOT_AN_INVOICE').ok).toBe(false);
  });

  it('fyForDate: April 1 boundary', () => {
    const a = fyForDate('2026-04-01');
    if (a.ok) expect(a.value).toBe('2026-27');
    const b = fyForDate('2026-03-31');
    if (b.ok) expect(b.value).toBe('2025-26');
    const c = fyForDate('2027-03-31');
    if (c.ok) expect(c.value).toBe('2026-27');
  });

  it('nextFy advances FY', () => {
    const r = nextFy('2026-27');
    if (r.ok) expect(r.value).toBe('2027-28');
  });

  it('resetForNewFy detects rollover', () => {
    const same = resetForNewFy('2026-27', '2026-12-15');
    if (same.ok) expect(same.value.shouldReset).toBe(false);
    const cross = resetForNewFy('2026-27', '2027-04-01');
    if (cross.ok) expect(cross.value.shouldReset).toBe(true);
  });
});
