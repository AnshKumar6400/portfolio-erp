import { describe, expect, it } from 'vitest';
import { buildCancelPayload } from '../../src/e-invoice/cancel.js';
import { buildIrnPayload } from '../../src/e-invoice/payload.js';
import { computeTax } from '../../src/tax-calc/compute.js';

const TG = '36AAJCC4328F1ZR';
// Synthetic mock buyer GSTIN for KA — checksum not verified by IRP schema.
const KA = '29AAACI1681G1ZM';

describe('e-invoice/payload', () => {
  it('builds a v1.1 payload that matches schema', () => {
    const tax = computeTax({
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
    expect(tax.ok).toBe(true);
    if (!tax.ok) return;

    const r = buildIrnPayload({
      doc: { type: 'INV', number: 'RC/2026-27/0001', dateIso: '2026-05-09' },
      seller: {
        gstin: TG,
        legalName: 'Caropet Technologies Private Limited',
        tradeName: 'RAPID CIRCUITRY',
        addressLine1: '6-3-628/7/1, Anand Nagar Colony',
        city: 'Hyderabad',
        pincode: 500004,
        stateCode: '36',
      },
      buyer: {
        gstin: KA,
        legalName: 'Test Buyer Pvt Ltd',
        addressLine1: 'Test Address',
        city: 'Bengaluru',
        pincode: 560001,
        stateCode: '29',
      },
      items: [
        {
          serial: '1',
          description: 'PCB FR4 Multilayer',
          hsnCode: '85340000',
          isService: false,
          unitPriceInPaise: 100000n,
          taxLine: tax.value.taxBreakup[0]!,
        },
      ],
      taxResult: tax.value,
      supplyType: 'B2B',
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.Version).toBe('1.1');
      expect(r.value.DocDtls.No).toBe('RC/2026-27/0001');
      expect(r.value.DocDtls.Dt).toBe('09/05/2026');
      expect(r.value.SellerDtls.Gstin).toBe(TG);
      expect(r.value.BuyerDtls.Pos).toBe('29');
      expect(r.value.ItemList.length).toBe(1);
      expect(r.value.ValDtls.IgstVal).toBe(180);
      expect(r.value.ValDtls.TotInvVal).toBe(1180);
    }
  });

  it('rejects bad ISO date', () => {
    const tax = computeTax({
      supplierGstin: TG,
      billToState: '36',
      shipToState: '36',
      lineItems: [{ id: 'L1', hsnSac: '85340000', unitPriceInPaise: 100n, gstRatePercent: 18 }],
    });
    if (!tax.ok) throw new Error('precondition failed');

    const r = buildIrnPayload({
      doc: { type: 'INV', number: 'X1', dateIso: '09-05-2026' },
      seller: {
        gstin: TG,
        legalName: 'Caropet',
        addressLine1: 'X',
        city: 'Hyd',
        pincode: 500004,
        stateCode: '36',
      },
      buyer: {
        gstin: TG,
        legalName: 'Buyer',
        addressLine1: 'X',
        city: 'Hyd',
        pincode: 500004,
        stateCode: '36',
      },
      items: [
        {
          serial: '1',
          description: 'X',
          hsnCode: '85340000',
          isService: false,
          unitPriceInPaise: 100n,
          taxLine: tax.value.taxBreakup[0]!,
        },
      ],
      taxResult: tax.value,
      supplyType: 'B2B',
    });
    expect(r.ok).toBe(false);
  });
});

describe('e-invoice/cancel', () => {
  it('builds valid cancel payload', () => {
    const irn = 'a'.repeat(64);
    const r = buildCancelPayload({ irn, reason: '1', remarks: 'duplicate billing' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.Irn).toBe(irn);
      expect(r.value.CnlRsn).toBe('1');
    }
  });

  it('rejects too-short remarks', () => {
    const irn = 'a'.repeat(64);
    const r = buildCancelPayload({ irn, reason: '1', remarks: 'X' });
    expect(r.ok).toBe(false);
  });

  it('rejects wrong-length IRN', () => {
    const r = buildCancelPayload({ irn: 'too-short', reason: '1', remarks: 'reason text here' });
    expect(r.ok).toBe(false);
  });
});
