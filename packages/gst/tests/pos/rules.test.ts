import { describe, expect, it } from 'vitest';
import { generateMockGstin } from '../../src/gstin/mock.js';
import { placeOfSupply } from '../../src/pos/rules.js';

const TG = '36AAJCC4328F1ZR';

describe('pos/rules', () => {
  it('intra-state Telangana goods -> CGST_SGST', () => {
    const r = placeOfSupply({
      supplierGstin: TG,
      billToState: '36',
      shipToState: '36',
      isService: false,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.taxType).toBe('CGST_SGST');
      expect(r.value.pos).toBe('36');
    }
  });

  it('inter-state TG -> KA goods -> IGST', () => {
    const r = placeOfSupply({
      supplierGstin: TG,
      billToState: '29',
      shipToState: '29',
      isService: false,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.taxType).toBe('IGST');
      expect(r.value.pos).toBe('29');
    }
  });

  it('service POS uses billToState (location of recipient)', () => {
    const r = placeOfSupply({
      supplierGstin: TG,
      billToState: '27',
      shipToState: '36',
      isService: true,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.pos).toBe('27');
      expect(r.value.taxType).toBe('IGST');
    }
  });

  it('intra-UT both UTs -> CGST_UTGST', () => {
    const delhi = generateMockGstin('07');
    const r = placeOfSupply({
      supplierGstin: delhi,
      billToState: '07',
      shipToState: '07',
      isService: false,
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.taxType).toBe('CGST_UTGST');
  });

  it('export with LUT (lutEnabled=true) -> ZERO_RATED', () => {
    const r = placeOfSupply({
      supplierGstin: TG,
      billToState: '96',
      shipToState: '96',
      isService: true,
      exportType: 'WITH_LUT',
      lutEnabled: true,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.taxType).toBe('ZERO_RATED');
      expect(r.value.pos).toBe('96');
    }
  });

  it('export marked WITH_LUT but lutEnabled=false falls back to IGST', () => {
    const r = placeOfSupply({
      supplierGstin: TG,
      billToState: '96',
      shipToState: '96',
      isService: true,
      exportType: 'WITH_LUT',
      lutEnabled: false,
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.taxType).toBe('EXPORT_WITH_IGST');
  });

  it('export WITH_IGST -> EXPORT_WITH_IGST', () => {
    const r = placeOfSupply({
      supplierGstin: TG,
      billToState: '96',
      shipToState: '96',
      isService: false,
      exportType: 'WITH_IGST',
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.taxType).toBe('EXPORT_WITH_IGST');
  });

  it('SEZ_WITH_LUT -> ZERO_RATED (POS = ship-to)', () => {
    const r = placeOfSupply({
      supplierGstin: TG,
      billToState: '36',
      shipToState: '29',
      isService: false,
      exportType: 'SEZ_WITH_LUT',
      lutEnabled: true,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.taxType).toBe('ZERO_RATED');
      expect(r.value.pos).toBe('29');
    }
  });

  it('DEEMED_EXPORT -> IGST', () => {
    const r = placeOfSupply({
      supplierGstin: TG,
      billToState: '36',
      shipToState: '36',
      isService: false,
      exportType: 'DEEMED_EXPORT',
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.taxType).toBe('IGST');
  });

  it('rejects invalid supplier GSTIN', () => {
    const r = placeOfSupply({
      supplierGstin: 'NOT_A_GSTIN',
      billToState: '36',
      shipToState: '36',
      isService: false,
    });
    expect(r.ok).toBe(false);
  });

  it('rejects missing POS state for goods', () => {
    const r = placeOfSupply({
      supplierGstin: TG,
      billToState: '',
      shipToState: '',
      isService: false,
    });
    expect(r.ok).toBe(false);
  });

  it('B2C unregistered customer is fine — uses ship-to', () => {
    const r = placeOfSupply({
      supplierGstin: TG,
      customerGstin: null,
      billToState: '36',
      shipToState: '24',
      isService: false,
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.taxType).toBe('IGST');
  });
});
