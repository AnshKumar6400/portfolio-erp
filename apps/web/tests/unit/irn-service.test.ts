import { buildIrpPayload, nextRetryAt } from '@/lib/irn-service';
import { describe, expect, it } from 'vitest';

// Minimal tax-invoice row shape buildIrpPayload actually reads.
function makeDoc(overrides: Record<string, unknown> = {}) {
  return {
    docNumber: 'RC/AK/26/JUL/001',
    docDate: new Date('2026-07-10T00:00:00Z'),
    placeOfSupplyStateCode: '29',
    subtotal: '30000.00',
    cgst: '2700.00',
    sgst: '2700.00',
    igst: '0.00',
    total: '35400.00',
    customerSnapshot: { legalName: 'Acme Pvt Ltd', gstin: '29ABCDE1234F1Z5' },
    ...overrides,
    // biome-ignore lint/suspicious/noExplicitAny: test fixture cast to the row type
  } as any;
}

describe('buildIrpPayload', () => {
  it('maps a tax-invoice row into the NIC IRP v1.1 shape', () => {
    const p = buildIrpPayload(makeDoc());

    expect(p.Version).toBe('1.1');
    expect(p.TranDtls).toEqual({ TaxSch: 'GST', SupTyp: 'B2B', RegRev: 'N' });
    expect(p.DocDtls.Typ).toBe('INV');
    expect(p.DocDtls.No).toBe('RC/AK/26/JUL/001');
    // Date must be DD/MM/YYYY for the IRP.
    expect(p.DocDtls.Dt).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(p.DocDtls.Dt).toBe('10/07/2026');
  });

  it('carries the buyer GSTIN + place of supply from the snapshot', () => {
    const p = buildIrpPayload(makeDoc());
    expect(p.BuyerDtls.Gstin).toBe('29ABCDE1234F1Z5');
    expect(p.BuyerDtls.LglNm).toBe('Acme Pvt Ltd');
    expect(p.BuyerDtls.Pos).toBe('29');
    expect(p.BuyerDtls.Stcd).toBe('29');
  });

  it('falls back to URP / Unknown when the customer has no GSTIN', () => {
    const p = buildIrpPayload(makeDoc({ customerSnapshot: {} }));
    expect(p.BuyerDtls.Gstin).toBe('URP');
    expect(p.BuyerDtls.LglNm).toBe('Unknown');
  });

  it('carries the numeric tax breakup into ValDtls', () => {
    const p = buildIrpPayload(makeDoc());
    expect(p.ValDtls.AssVal).toBe(30000);
    expect(p.ValDtls.CgstVal).toBe(2700);
    expect(p.ValDtls.SgstVal).toBe(2700);
    expect(p.ValDtls.IgstVal).toBe(0);
    expect(p.ValDtls.TotInvVal).toBe(35400);
  });
});

describe('nextRetryAt', () => {
  it('backs off further with each retry and never goes backwards', () => {
    const now = Date.now();
    const first = nextRetryAt(1).getTime();
    const later = nextRetryAt(3).getTime();
    expect(first).toBeGreaterThanOrEqual(now);
    expect(later).toBeGreaterThan(first);
  });

  it('clamps beyond the schedule to the max backoff', () => {
    const capped = nextRetryAt(99).getTime();
    // 3600s max backoff — allow a little slack for execution time.
    expect(capped - Date.now()).toBeLessThanOrEqual(3600 * 1000 + 5000);
    expect(capped - Date.now()).toBeGreaterThan(3000 * 1000);
  });
});
