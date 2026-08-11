/**
 * Unit tests for customer master.
 *
 * Covers:
 *   - customerInputSchema: valid input, invalid GSTIN rejected, invalid pincode
 *     rejected, place-of-supply derivation logic.
 *   - CustomerList filtering logic with mock data.
 *
 * No DB or network calls — pure Vitest only.
 */

import { customerInputSchema } from '@/server/schemas/customer';
import { validateGstin } from '@rapidcircuitry/gst';
import { describe, expect, it } from 'vitest';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

/** Valid Telangana GSTIN (state code 36, correct checksum). */
const VALID_GSTIN = '36AAJCC4328F1ZR';

const baseBilling = {
  line1: 'Plot 12, HITEC City',
  city: 'Hyderabad',
  stateCode: '36',
  pincode: '500081',
  country: 'India',
};

const baseInput = {
  legalName: 'Acme Circuits Pvt Ltd',
  billingAddress: baseBilling,
  creditLimit: 50000,
  paymentTermsDays: 30,
  orgId: '00000000-0000-0000-0000-000000000001',
};

// ---------------------------------------------------------------------------
// customerInputSchema — valid cases
// ---------------------------------------------------------------------------

describe('customerInputSchema — valid input', () => {
  it('accepts minimal required fields', () => {
    const result = customerInputSchema.safeParse(baseInput);
    expect(result.success).toBe(true);
  });

  it('accepts full valid input with GSTIN and all optional fields', () => {
    const result = customerInputSchema.safeParse({
      ...baseInput,
      tradeName: 'Acme',
      gstin: VALID_GSTIN,
      pan: 'AAJCC4328F',
      primaryEmail: 'accounts@acme.example',
      phone: '+91-9876543210',
      shippingAddress: {
        sameAsBilling: false,
        line1: 'Warehouse 5',
        city: 'Pune',
        stateCode: '27',
        pincode: '411001',
        country: 'India',
      },
    });
    expect(result.success).toBe(true);
  });

  it('accepts a same-as-billing shipping block with empty fields (regression: hidden-field save)', () => {
    const result = customerInputSchema.safeParse({
      ...baseInput,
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
    const result = customerInputSchema.safeParse({
      ...baseInput,
      shippingAddress: { sameAsBilling: false, line1: '', city: '', stateCode: '', pincode: '' },
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('shippingAddress.line1');
    }
  });

  it('accepts zero credit limit', () => {
    expect(customerInputSchema.safeParse({ ...baseInput, creditLimit: 0 }).success).toBe(true);
  });

  it('accepts paymentTermsDays at boundary values 0 and 365', () => {
    expect(customerInputSchema.safeParse({ ...baseInput, paymentTermsDays: 0 }).success).toBe(true);
    expect(customerInputSchema.safeParse({ ...baseInput, paymentTermsDays: 365 }).success).toBe(
      true,
    );
  });

  it('accepts absent GSTIN (B2C / unregistered customer)', () => {
    const result = customerInputSchema.safeParse({
      ...baseInput,
      gstin: undefined,
    });
    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// customerInputSchema — GSTIN validation
// ---------------------------------------------------------------------------

describe('customerInputSchema — invalid GSTIN rejected', () => {
  it('rejects a too-short GSTIN string', () => {
    const result = customerInputSchema.safeParse({
      ...baseInput,
      gstin: '36INVALID',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors.gstin).toBeDefined();
    }
  });

  it('rejects GSTIN with bad checksum', () => {
    // Structurally valid format but wrong final checksum char
    const badChecksum = '36AAJCC4328F1ZX';
    expect(validateGstin(badChecksum).valid).toBe(false);

    const result = customerInputSchema.safeParse({
      ...baseInput,
      gstin: badChecksum,
    });
    expect(result.success).toBe(false);
  });

  it('rejects GSTIN with state code 00 (not a valid GSTN state)', () => {
    const result = customerInputSchema.safeParse({
      ...baseInput,
      gstin: '00AAJCC4328F1ZR',
    });
    expect(result.success).toBe(false);
  });

  it('accepts the known-good reference GSTIN', () => {
    expect(validateGstin(VALID_GSTIN).valid).toBe(true);
    expect(customerInputSchema.safeParse({ ...baseInput, gstin: VALID_GSTIN }).success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// customerInputSchema — pincode validation
// ---------------------------------------------------------------------------

describe('customerInputSchema — invalid pincode rejected', () => {
  it('rejects a 5-digit pincode', () => {
    const result = customerInputSchema.safeParse({
      ...baseInput,
      billingAddress: { ...baseBilling, pincode: '50008' },
    });
    expect(result.success).toBe(false);
  });

  it('rejects a 7-digit pincode', () => {
    const result = customerInputSchema.safeParse({
      ...baseInput,
      billingAddress: { ...baseBilling, pincode: '5000810' },
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-numeric pincode', () => {
    const result = customerInputSchema.safeParse({
      ...baseInput,
      billingAddress: { ...baseBilling, pincode: 'ABC123' },
    });
    expect(result.success).toBe(false);
  });

  it('accepts a valid 6-digit pincode', () => {
    const result = customerInputSchema.safeParse({
      ...baseInput,
      billingAddress: { ...baseBilling, pincode: '110001' },
    });
    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Place-of-supply derivation logic
// ---------------------------------------------------------------------------

describe('place-of-supply derivation', () => {
  /**
   * The derivation logic lives in the server action.
   * We test it here by replicating the pure function inline —
   * matching exactly what `derivePlaceOfSupply` in customers.ts does.
   */
  function derivePlaceOfSupply(gstin: string | undefined, billingStateCode: string): string {
    if (gstin) {
      const result = validateGstin(gstin);
      if (result.valid) return result.parts.stateCode;
    }
    return billingStateCode;
  }

  it('extracts state code 36 (Telangana) from the reference GSTIN', () => {
    const r = validateGstin(VALID_GSTIN);
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.parts.stateCode).toBe('36');
  });

  it('falls back to billingAddress.stateCode when GSTIN is absent', () => {
    expect(derivePlaceOfSupply(undefined, '29')).toBe('29'); // Karnataka
    expect(derivePlaceOfSupply(undefined, '27')).toBe('27'); // Maharashtra
  });

  it('falls back to billingAddress.stateCode when GSTIN is empty string', () => {
    expect(derivePlaceOfSupply('', '27')).toBe('27');
  });

  it('uses GSTIN state code (36) even when billingAddress.stateCode differs (27)', () => {
    // GSTIN is Telangana (36), billing says Maharashtra (27) — GSTIN wins
    expect(derivePlaceOfSupply(VALID_GSTIN, '27')).toBe('36');
  });
});

// ---------------------------------------------------------------------------
// CustomerList filtering logic — pure unit tests (no DOM render)
// ---------------------------------------------------------------------------

describe('CustomerList filtering logic', () => {
  const rows = [
    { id: '1', legalName: 'Acme Circuits Pvt Ltd', isActive: true },
    { id: '2', legalName: 'Beta Components Ltd', isActive: true },
    { id: '3', legalName: 'Gamma Inactive Corp', isActive: false },
  ];

  function filter(data: typeof rows, search: string, showInactive: boolean) {
    return data.filter((c) => {
      if (!showInactive && !c.isActive) return false;
      if (search.trim().length === 0) return true;
      return c.legalName.toLowerCase().includes(search.trim().toLowerCase());
    });
  }

  it('hides inactive rows by default (showInactive=false)', () => {
    const result = filter(rows, '', false);
    expect(result.every((r) => r.isActive)).toBe(true);
    expect(result).toHaveLength(2);
  });

  it('shows inactive rows when showInactive=true', () => {
    const result = filter(rows, '', true);
    expect(result).toHaveLength(3);
  });

  it('filters by search term case-insensitively', () => {
    const result = filter(rows, 'acme', false);
    expect(result).toHaveLength(1);
    expect(result[0]?.legalName).toBe('Acme Circuits Pvt Ltd');
  });

  it('returns empty array when no name matches search', () => {
    const result = filter(rows, 'nonexistent', false);
    expect(result).toHaveLength(0);
  });

  it('empty search returns all active rows', () => {
    const result = filter(rows, '   ', false);
    expect(result).toHaveLength(2);
  });
});
