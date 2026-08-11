import { describe, expect, it } from 'vitest';
import {
  getBank,
  getDefaultSAC,
  getDocSeries,
  getGSTIN,
  getGst,
  getLegalEntity,
  listDocTypes,
  nextSequence,
} from '../src/accessors.js';
import { UnknownDocTypeError } from '../src/errors.js';
import { defineCompany } from '../src/testing.js';

const config = defineCompany();

describe('getLegalEntity', () => {
  it('returns the legalEntity sub-object with a valid PAN', () => {
    const entity = getLegalEntity(config);
    expect(entity.pan).toMatch(/^[A-Z]{5}[0-9]{4}[A-Z]$/);
  });
});

describe('getGSTIN', () => {
  it('returns a 15-character GSTIN string', () => {
    expect(getGSTIN(config)).toHaveLength(15);
  });
});

describe('getGst', () => {
  it('returns the gst sub-object with compositionScheme boolean', () => {
    const gst = getGst(config);
    expect(typeof gst.compositionScheme).toBe('boolean');
  });
});

describe('getBank', () => {
  it('returns the primary bank account with a valid IFSC', () => {
    const bank = getBank(config);
    expect(bank.accountType).toBe('Current');
    expect(bank.ifsc).toMatch(/^[A-Z]{4}0[A-Z0-9]{6}$/);
  });
});

describe('getDefaultSAC', () => {
  it('returns the default SAC code', () => {
    expect(getDefaultSAC(config)).toBe('998314');
  });
});

describe('getDocSeries', () => {
  it('returns the taxInvoice series with prefix RC and padding 4', () => {
    const series = getDocSeries(config, 'taxInvoice');
    expect(series.prefix).toBe('RC');
    expect(series.padding).toBe(4);
  });

  it('returns the receipt series with prefix RCT', () => {
    const series = getDocSeries(config, 'receipt');
    expect(series.prefix).toBe('RCT');
  });

  it('throws UnknownDocTypeError for an invalid doc type', () => {
    expect(() => getDocSeries(config, 'bogusType' as never)).toThrow(UnknownDocTypeError);
  });
});

describe('nextSequence', () => {
  it('formats sequence 1 as RC/2026-27/0001', () => {
    expect(nextSequence(config, 'taxInvoice', 1)).toBe('RC/2026-27/0001');
  });

  it('formats sequence 12 for receipt as RCT/2026-27/0012', () => {
    expect(nextSequence(config, 'receipt', 12)).toBe('RCT/2026-27/0012');
  });

  it('formats sequence 9999 without truncation', () => {
    expect(nextSequence(config, 'taxInvoice', 9999)).toBe('RC/2026-27/9999');
  });

  it('allows sequence 10000 to exceed padding width naturally', () => {
    expect(nextSequence(config, 'taxInvoice', 10000)).toBe('RC/2026-27/10000');
  });
});

describe('listDocTypes', () => {
  it('returns all 9 document type keys', () => {
    expect(listDocTypes()).toHaveLength(9);
    expect(listDocTypes()).toContain('taxInvoice');
    expect(listDocTypes()).toContain('exportInvoice');
    expect(listDocTypes()).toContain('receipt');
  });
});
