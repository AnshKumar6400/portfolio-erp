import { derivePlaceOfSupply, organizationInputSchema } from '@/server/schemas/organization';
import { describe, expect, it } from 'vitest';

describe('derivePlaceOfSupply', () => {
  it('uses the GSTIN state code when GSTIN is valid', () => {
    // 36 = Telangana; a valid Telangana GSTIN (correct checksum)
    expect(derivePlaceOfSupply('36AAJCC4328F1ZR', '07')).toBe('36');
  });
  it('falls back to billing state code when GSTIN is absent', () => {
    expect(derivePlaceOfSupply(undefined, '07')).toBe('07');
  });
});

describe('organizationInputSchema', () => {
  it('requires a legal name and billing address', () => {
    const r = organizationInputSchema.safeParse({});
    expect(r.success).toBe(false);
  });
  it('accepts a minimal customer organization', () => {
    const r = organizationInputSchema.safeParse({
      legalName: 'Acme Pvt Ltd',
      isCustomer: true,
      billingAddress: {
        line1: 'A',
        city: 'Hyderabad',
        stateCode: '36',
        pincode: '500001',
        country: 'India',
      },
    });
    expect(r.success).toBe(true);
  });
});
