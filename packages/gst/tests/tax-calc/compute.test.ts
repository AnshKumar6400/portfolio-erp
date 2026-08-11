import { describe, expect, it } from 'vitest';
import { computeTax } from '../../src/tax-calc/compute.js';

const TG = '36AAJCC4328F1ZR';

describe('tax-calc/compute', () => {
  it('intra-Telangana goods 18% -> CGST 9% + SGST 9%', () => {
    const r = computeTax({
      supplierGstin: TG,
      billToState: '36',
      shipToState: '36',
      isService: false,
      lineItems: [
        {
          id: 'L1',
          hsnSac: '85340000',
          unitPriceInPaise: 100000n,
          gstRatePercent: 18,
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.taxType).toBe('CGST_SGST');
      expect(r.value.cgstInPaise).toBe(9000n);
      expect(r.value.sgstInPaise).toBe(9000n);
      expect(r.value.igstInPaise).toBe(0n);
      expect(r.value.subtotalInPaise).toBe(100000n);
      expect(r.value.totalInPaise).toBe(118000n);
    }
  });

  it('inter-state TG -> KA -> full IGST', () => {
    const r = computeTax({
      supplierGstin: TG,
      billToState: '29',
      shipToState: '29',
      isService: false,
      lineItems: [
        {
          id: 'L1',
          hsnSac: '85340000',
          unitPriceInPaise: 100000n,
          gstRatePercent: 18,
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.taxType).toBe('IGST');
      expect(r.value.igstInPaise).toBe(18000n);
      expect(r.value.cgstInPaise).toBe(0n);
      expect(r.value.sgstInPaise).toBe(0n);
      expect(r.value.totalInPaise).toBe(118000n);
    }
  });

  it('export with LUT -> ZERO_RATED, no GST', () => {
    const r = computeTax({
      supplierGstin: TG,
      billToState: '96',
      shipToState: '96',
      isService: true,
      exportType: 'WITH_LUT',
      lutEnabled: true,
      lineItems: [
        {
          id: 'EX1',
          hsnSac: '998314',
          unitPriceInPaise: 1000000n,
          gstRatePercent: 18,
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.taxType).toBe('ZERO_RATED');
      expect(r.value.cgstInPaise).toBe(0n);
      expect(r.value.sgstInPaise).toBe(0n);
      expect(r.value.igstInPaise).toBe(0n);
      expect(r.value.totalInPaise).toBe(1000000n);
    }
  });

  it('export with IGST paid -> EXPORT_WITH_IGST', () => {
    const r = computeTax({
      supplierGstin: TG,
      billToState: '96',
      shipToState: '96',
      isService: true,
      exportType: 'WITH_IGST',
      lineItems: [
        {
          id: 'EX1',
          hsnSac: '998314',
          unitPriceInPaise: 1000000n,
          gstRatePercent: 18,
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.taxType).toBe('EXPORT_WITH_IGST');
      expect(r.value.igstInPaise).toBe(180000n);
    }
  });

  it('odd-paise rounding split keeps total exact', () => {
    const r = computeTax({
      supplierGstin: TG,
      billToState: '36',
      shipToState: '36',
      isService: false,
      lineItems: [
        {
          id: 'L1',
          hsnSac: '85340000',
          unitPriceInPaise: 12345n,
          gstRatePercent: 5,
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      const sum =
        (r.value.cgstInPaise as bigint) +
        (r.value.sgstInPaise as bigint) +
        (r.value.subtotalInPaise as bigint);
      expect(sum).toBe(r.value.totalInPaise);
    }
  });

  it('multiple lines add up', () => {
    const r = computeTax({
      supplierGstin: TG,
      billToState: '36',
      shipToState: '36',
      isService: false,
      lineItems: [
        { id: 'A', hsnSac: '85340000', unitPriceInPaise: 100000n, gstRatePercent: 18 },
        {
          id: 'B',
          hsnSac: '85371000',
          unitPriceInPaise: 200000n,
          gstRatePercent: 18,
          quantity: 2n,
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.subtotalInPaise).toBe(500000n);
      expect(r.value.cgstInPaise).toBe(45000n);
      expect(r.value.sgstInPaise).toBe(45000n);
      expect(r.value.totalInPaise).toBe(590000n);
    }
  });

  it('discount reduces taxable', () => {
    const r = computeTax({
      supplierGstin: TG,
      billToState: '36',
      shipToState: '36',
      isService: false,
      lineItems: [
        {
          id: 'L1',
          hsnSac: '85340000',
          unitPriceInPaise: 200000n,
          discountInPaise: 50000n,
          gstRatePercent: 18,
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.subtotalInPaise).toBe(150000n);
      expect(r.value.cgstInPaise).toBe(13500n);
    }
  });

  it('rejects empty line items', () => {
    const r = computeTax({
      supplierGstin: TG,
      billToState: '36',
      shipToState: '36',
      lineItems: [],
    });
    expect(r.ok).toBe(false);
  });

  it('rejects negative quantity', () => {
    const r = computeTax({
      supplierGstin: TG,
      billToState: '36',
      shipToState: '36',
      lineItems: [
        {
          id: 'L1',
          hsnSac: '85340000',
          unitPriceInPaise: 100000n,
          quantity: -1n,
          gstRatePercent: 18,
        },
      ],
    });
    expect(r.ok).toBe(false);
  });

  it('rejects discount > gross', () => {
    const r = computeTax({
      supplierGstin: TG,
      billToState: '36',
      shipToState: '36',
      lineItems: [
        {
          id: 'L1',
          hsnSac: '85340000',
          unitPriceInPaise: 100000n,
          discountInPaise: 200000n,
          gstRatePercent: 18,
        },
      ],
    });
    expect(r.ok).toBe(false);
  });
});
