import { vendorInputSchema } from '@/server/schemas/vendor';
import { describe, expect, it } from 'vitest';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const validBillingAddress = {
  line1: 'Plot 12, KIADB Industrial Area',
  city: 'Hyderabad',
  state: 'Telangana',
  stateCode: '36',
  pincode: '500032',
  country: 'India',
};

function validBase() {
  return {
    legalName: 'Acme Electronics Pvt Ltd',
    msme: false,
    defaultTdsSection: 'none' as const,
    paymentTermsDays: 30,
    billingAddress: { ...validBillingAddress },
  };
}

// ---------------------------------------------------------------------------
// Valid cases
// ---------------------------------------------------------------------------

describe('vendorInputSchema — valid', () => {
  it('accepts a minimal vendor (no GSTIN, no bank)', () => {
    const result = vendorInputSchema.safeParse(validBase());
    expect(result.success).toBe(true);
  });

  it('accepts a vendor with a valid GSTIN (36AAJCC4328F1ZR)', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      gstin: '36AAJCC4328F1ZR',
    });
    expect(result.success).toBe(true);
  });

  it('accepts an MSME vendor with Udyam registration', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      msme: true,
      udyamRegistration: 'UDYAM-TG-12-1234567',
      paymentTermsDays: 45,
    });
    expect(result.success).toBe(true);
  });

  it('accepts a vendor with all three bank fields filled', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankAccountName: 'Acme Electronics Pvt Ltd',
      bankAccountNumber: '00123456789012',
      bankIfsc: 'HDFC0001234',
    });
    expect(result.success).toBe(true);
  });

  it('accepts when all bank fields are absent (no bank section)', () => {
    const result = vendorInputSchema.safeParse(validBase());
    expect(result.success).toBe(true);
  });

  it('accepts all tdsSection enum values', () => {
    const sections = ['194C', '194J', '194Q', '194I', '194H', '194O', 'none'] as const;
    for (const section of sections) {
      const result = vendorInputSchema.safeParse({
        ...validBase(),
        defaultTdsSection: section,
      });
      expect(result.success, `failed for defaultTdsSection: ${section}`).toBe(true);
    }
  });

  it('accepts empty string GSTIN (treated as absent)', () => {
    const result = vendorInputSchema.safeParse({ ...validBase(), gstin: '' });
    expect(result.success).toBe(true);
  });

  it('accepts paymentTermsDays = 0', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      paymentTermsDays: 0,
    });
    expect(result.success).toBe(true);
  });

  it('accepts paymentTermsDays = 180', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      paymentTermsDays: 180,
    });
    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// GSTIN validation
// ---------------------------------------------------------------------------

describe('vendorInputSchema — GSTIN', () => {
  it('rejects a GSTIN that is too short (14 chars)', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      gstin: '36AAJCC4328F1Z',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a GSTIN with bad checksum', () => {
    // 36AAJCC4328F1ZR is valid; change last char to corrupt checksum
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      gstin: '36AAJCC4328F1ZX',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a GSTIN with obviously wrong format', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      gstin: 'NOTGSTIN',
    });
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// IFSC validation
// ---------------------------------------------------------------------------

describe('vendorInputSchema — IFSC (bankIfsc)', () => {
  it('rejects a lowercase IFSC', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankAccountName: 'Acme Pvt Ltd',
      bankAccountNumber: '12345678',
      bankIfsc: 'hdfc0001234',
    });
    expect(result.success).toBe(false);
  });

  it("rejects IFSC where 5th character is not '0'", () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankAccountName: 'Acme Pvt Ltd',
      bankAccountNumber: '12345678',
      bankIfsc: 'HDFC1001234', // '1' at position 4
    });
    expect(result.success).toBe(false);
  });

  it('rejects IFSC that is too short', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankAccountName: 'Acme Pvt Ltd',
      bankAccountNumber: '12345678',
      bankIfsc: 'HDFC0',
    });
    expect(result.success).toBe(false);
  });

  it('rejects IFSC that is too long (12 chars)', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankAccountName: 'Acme Pvt Ltd',
      bankAccountNumber: '12345678',
      bankIfsc: 'HDFC000123456',
    });
    expect(result.success).toBe(false);
  });

  it('accepts HDFC0001234 (standard IFSC)', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankAccountName: 'Acme Pvt Ltd',
      bankAccountNumber: '12345678',
      bankIfsc: 'HDFC0001234',
    });
    expect(result.success).toBe(true);
  });

  it('accepts ICIC0000001 (alphanumeric suffix)', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankAccountName: 'Acme Pvt Ltd',
      bankAccountNumber: '12345678',
      bankIfsc: 'ICIC0000001',
    });
    expect(result.success).toBe(true);
  });

  it('accepts SBIN0001234 (SBI format)', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankAccountName: 'Acme Pvt Ltd',
      bankAccountNumber: '12345678',
      bankIfsc: 'SBIN0001234',
    });
    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// MSME without Udyam — cross-field refine
// ---------------------------------------------------------------------------

describe('vendorInputSchema — MSME requires Udyam', () => {
  it('rejects msme=true with empty udyamRegistration', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      msme: true,
      udyamRegistration: '',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const err = result.error.errors.find((e) => e.path.includes('udyamRegistration'));
      expect(err).toBeDefined();
      expect(err?.message).toMatch(/udyam/i);
    }
  });

  it('rejects msme=true with undefined udyamRegistration', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      msme: true,
      // udyamRegistration absent
    });
    expect(result.success).toBe(false);
  });

  it('passes msme=false with no udyamRegistration', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      msme: false,
    });
    expect(result.success).toBe(true);
  });

  it('passes msme=true with a valid Udyam ARN', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      msme: true,
      udyamRegistration: 'UDYAM-TG-12-1234567',
      paymentTermsDays: 45,
    });
    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Partial bank details rejected — cross-field refine
// ---------------------------------------------------------------------------

describe('vendorInputSchema — partial bank details rejected', () => {
  it('rejects when only bankAccountName is provided', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankAccountName: 'Acme Pvt Ltd',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const err = result.error.errors.find((e) => e.path.includes('bankAccountName'));
      expect(err).toBeDefined();
    }
  });

  it('rejects when accountName + accountNumber provided but IFSC missing', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankAccountName: 'Acme Pvt Ltd',
      bankAccountNumber: '12345678',
      bankIfsc: '',
    });
    expect(result.success).toBe(false);
  });

  it('rejects when only IFSC is provided', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankIfsc: 'HDFC0001234',
    });
    expect(result.success).toBe(false);
  });

  it('accepts when all three bank fields are valid', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      bankAccountName: 'Acme Electronics Pvt Ltd',
      bankAccountNumber: '00123456789012',
      bankIfsc: 'SBIN0001234',
    });
    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// legalName validation
// ---------------------------------------------------------------------------

describe('vendorInputSchema — legalName', () => {
  it('rejects empty legalName', () => {
    const result = vendorInputSchema.safeParse({ ...validBase(), legalName: '' });
    expect(result.success).toBe(false);
  });

  it('rejects missing legalName', () => {
    const { legalName: _omit, ...rest } = validBase();
    const result = vendorInputSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// paymentTermsDays bounds
// ---------------------------------------------------------------------------

describe('vendorInputSchema — paymentTermsDays bounds', () => {
  it('rejects paymentTermsDays = 181', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      paymentTermsDays: 181,
    });
    expect(result.success).toBe(false);
  });

  it('rejects paymentTermsDays = -1', () => {
    const result = vendorInputSchema.safeParse({
      ...validBase(),
      paymentTermsDays: -1,
    });
    expect(result.success).toBe(false);
  });
});
