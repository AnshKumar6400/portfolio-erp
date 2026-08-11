import { describe, expect, it } from 'vitest';
import { HSN_SAC_CATALOG } from '../../src/hsn-sac/catalog.js';
import { defaultRateForCode, lookupByCode, searchCatalog } from '../../src/hsn-sac/lookup.js';
import { disclosureForAato, validateCode } from '../../src/hsn-sac/validate.js';

describe('hsn-sac/catalog', () => {
  it('contains the core electronics codes', () => {
    const codes = HSN_SAC_CATALOG.map((e) => e.code);
    expect(codes).toContain('85340000');
    expect(codes).toContain('85371000');
    expect(codes).toContain('998314');
    expect(codes).toContain('998739');
  });

  it('defaultRateForCode for 998314 is 18', () => {
    expect(defaultRateForCode('998314')).toBe(18);
  });

  it('defaultRateForCode for unknown code falls back to 18', () => {
    expect(defaultRateForCode('99999999')).toBe(18);
  });

  it('lookupByCode hit', () => {
    const e = lookupByCode('85340000');
    expect(e).toBeDefined();
    expect(e?.kind).toBe('HSN');
  });

  it('lookupByCode miss returns null', () => {
    expect(lookupByCode('99999999')).toBeNull();
  });

  it('searchCatalog finds by description', () => {
    const r = searchCatalog('PCB');
    expect(r.length).toBeGreaterThan(0);
  });

  it('searchCatalog empty query returns nothing', () => {
    expect(searchCatalog('')).toEqual([]);
  });
});

describe('hsn-sac/validate', () => {
  it('validates 4/6/8 digit HSN', () => {
    expect(validateCode('8534', 'HSN').ok).toBe(true);
    expect(validateCode('853400', 'HSN').ok).toBe(true);
    expect(validateCode('85340000', 'HSN').ok).toBe(true);
  });

  it('rejects 5-digit HSN', () => {
    expect(validateCode('85340', 'HSN').ok).toBe(false);
  });

  it('validates 6-digit SAC', () => {
    expect(validateCode('998314', 'SAC').ok).toBe(true);
  });

  it('rejects 4-digit SAC', () => {
    expect(validateCode('9983', 'SAC').ok).toBe(false);
  });

  it('auto detects SAC by leading 99', () => {
    const r = validateCode('998314');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.kind).toBe('SAC');
  });

  it('auto detects HSN otherwise', () => {
    const r = validateCode('8534');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.kind).toBe('HSN');
  });

  it('disclosureForAato returns 4-digit when AATO < 5', () => {
    expect(disclosureForAato('85340000', 1)).toBe('8534');
  });

  it('disclosureForAato returns 6-digit when AATO >= 5', () => {
    expect(disclosureForAato('85340000', 10)).toBe('853400');
  });
});
