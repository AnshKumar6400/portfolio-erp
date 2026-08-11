import { organizationInputSchema } from '@/server/schemas/organization';
import { describe, expect, it } from 'vitest';

const base = {
  legalName: 'Acme Pvt Ltd',
  isCustomer: true,
  isSupplier: false,
  defaultTdsSection: 'none' as const,
  billingAddress: {
    line1: 'Demo Address',
    line2: '',
    city: 'Hyderabad',
    stateCode: '36',
    pincode: '500001',
    country: 'India',
  },
};

describe('organizationInputSchema — shipping address', () => {
  it('accepts a same-as-billing shipping block with empty fields (regression: customer/vendor save)', () => {
    const result = organizationInputSchema.safeParse({
      ...base,
      shippingAddress: {
        sameAsBilling: true,
        line1: '',
        line2: '',
        city: '',
        stateCode: '',
        pincode: '',
        country: 'India',
      },
    });
    expect(result.success).toBe(true);
  });

  it('still rejects a distinct (sameAsBilling=false) shipping address left blank', () => {
    const result = organizationInputSchema.safeParse({
      ...base,
      shippingAddress: {
        sameAsBilling: false,
        line1: '',
        city: '',
        stateCode: '',
        pincode: '',
        country: 'India',
      },
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('shippingAddress.line1');
    }
  });

  it('accepts a fully-filled distinct shipping address', () => {
    const result = organizationInputSchema.safeParse({
      ...base,
      shippingAddress: {
        sameAsBilling: false,
        line1: 'Other Street',
        line2: '',
        city: 'Mumbai',
        stateCode: '27',
        pincode: '400001',
        country: 'India',
      },
    });
    expect(result.success).toBe(true);
  });
});
