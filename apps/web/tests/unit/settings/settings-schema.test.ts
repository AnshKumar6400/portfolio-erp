import {
  SETTINGS_SECTIONS,
  bankingSchema,
  brandingSchema,
  companySchema,
  contactSchema,
  defaultsSchema,
  gstWriteableSchema,
  sectionSchemas,
} from '@/server/schemas/settings';
import { describe, expect, it } from 'vitest';

// ---------------------------------------------------------------------------
// bankingSchema — 11 tests
// ---------------------------------------------------------------------------

describe('bankingSchema', () => {
  const valid = {
    accountName: 'Caropet Technologies Private Limited',
    bankName: 'Kotak Mahindra Bank',
    accountNumber: '5545498909',
    ifsc: 'KKBK0007461',
    accountType: 'Current' as const,
    branch: 'Hyderabad',
    swift: '',
  };

  it('accepts a fully valid banking payload', () => {
    expect(bankingSchema.safeParse(valid).success).toBe(true);
  });

  it('accepts payload without optional branch and swift', () => {
    const { branch: _b, swift: _s, ...minimal } = valid;
    expect(bankingSchema.safeParse(minimal).success).toBe(true);
  });

  it('rejects empty accountName', () => {
    const result = bankingSchema.safeParse({ ...valid, accountName: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten().fieldErrors.accountName).toBeDefined();
    }
  });

  it('rejects accountNumber longer than 20 characters', () => {
    const result = bankingSchema.safeParse({
      ...valid,
      accountNumber: '123456789012345678901',
    });
    expect(result.success).toBe(false);
  });

  it('rejects accountNumber containing special characters', () => {
    const result = bankingSchema.safeParse({ ...valid, accountNumber: 'ACC-12345' });
    expect(result.success).toBe(false);
  });

  it('rejects IFSC that is entirely lowercase', () => {
    const result = bankingSchema.safeParse({ ...valid, ifsc: 'kkbk0007461' });
    expect(result.success).toBe(false);
  });

  it('rejects IFSC where 5th character is not 0', () => {
    const result = bankingSchema.safeParse({ ...valid, ifsc: 'KKBK1007461' });
    expect(result.success).toBe(false);
  });

  it('rejects invalid accountType', () => {
    const result = bankingSchema.safeParse({ ...valid, accountType: 'NRI' });
    expect(result.success).toBe(false);
  });

  it('accepts all valid accountType enum values', () => {
    for (const t of ['Current', 'Savings', 'EEFC', 'CC', 'OD'] as const) {
      expect(bankingSchema.safeParse({ ...valid, accountType: t }).success).toBe(true);
    }
  });

  it('rejects a malformed SWIFT code', () => {
    const result = bankingSchema.safeParse({ ...valid, swift: 'BAD' });
    expect(result.success).toBe(false);
  });

  it('accepts a valid 8-character SWIFT code', () => {
    expect(bankingSchema.safeParse({ ...valid, swift: 'KKBKINBB' }).success).toBe(true);
  });

  it('accepts a valid 11-character SWIFT code', () => {
    expect(bankingSchema.safeParse({ ...valid, swift: 'KKBKINBBXXX' }).success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// gstWriteableSchema — 9 tests
// ---------------------------------------------------------------------------

describe('gstWriteableSchema', () => {
  const valid = {
    lutArn: 'AD360622037640D',
    lutValidFrom: '2026-04-01',
    lutValidTo: '2027-03-31',
    eInvoiceApplicable: false,
  };

  it('accepts a fully valid GST writable payload', () => {
    expect(gstWriteableSchema.safeParse(valid).success).toBe(true);
  });

  it('accepts an empty payload (all fields optional)', () => {
    expect(gstWriteableSchema.safeParse({}).success).toBe(true);
  });

  it('accepts null eInvoiceApplicable', () => {
    expect(gstWriteableSchema.safeParse({ ...valid, eInvoiceApplicable: null }).success).toBe(true);
  });

  it('accepts eInvoiceApplicable: true', () => {
    expect(gstWriteableSchema.safeParse({ ...valid, eInvoiceApplicable: true }).success).toBe(true);
  });

  it('rejects lutValidTo before lutValidFrom', () => {
    const result = gstWriteableSchema.safeParse({
      ...valid,
      lutValidFrom: '2026-04-01',
      lutValidTo: '2025-03-31',
    });
    expect(result.success).toBe(false);
  });

  it('accepts lutValidFrom equal to lutValidTo (same-day)', () => {
    expect(
      gstWriteableSchema.safeParse({
        ...valid,
        lutValidFrom: '2026-04-01',
        lutValidTo: '2026-04-01',
      }).success,
    ).toBe(true);
  });

  it('rejects malformed lutValidFrom (DD-MM-YYYY format)', () => {
    const result = gstWriteableSchema.safeParse({ ...valid, lutValidFrom: '01-04-2026' });
    expect(result.success).toBe(false);
  });

  it('rejects malformed lutValidTo (slash-separated)', () => {
    const result = gstWriteableSchema.safeParse({ ...valid, lutValidTo: '31/03/2027' });
    expect(result.success).toBe(false);
  });

  it('rejects non-boolean eInvoiceApplicable string', () => {
    const result = gstWriteableSchema.safeParse({ ...valid, eInvoiceApplicable: 'yes' });
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// brandingSchema — 11 tests
// ---------------------------------------------------------------------------

describe('brandingSchema', () => {
  const valid = {
    primaryColor: '#10B981',
    secondaryColor: '#000000',
    accentColor: '#059669',
    displayFont: 'Mokoto',
    bodyFont: 'Inter',
    logoFile: 'https://blob.vercel-storage.com/logo.png',
    wordmarkText: 'RAPID CIRCUITRY',
    subtitleText: 'Caropet Technologies Private Limited',
  };

  it('accepts a fully valid branding payload', () => {
    expect(brandingSchema.safeParse(valid).success).toBe(true);
  });

  it('accepts payload without optional accentColor and subtitleText', () => {
    const { accentColor: _a, subtitleText: _s, ...minimal } = valid;
    expect(brandingSchema.safeParse(minimal).success).toBe(true);
  });

  it('rejects primaryColor missing the hash prefix', () => {
    const result = brandingSchema.safeParse({ ...valid, primaryColor: '10B981' });
    expect(result.success).toBe(false);
  });

  it('rejects primaryColor with 3-digit shorthand (#RGB)', () => {
    const result = brandingSchema.safeParse({ ...valid, primaryColor: '#ABC' });
    expect(result.success).toBe(false);
  });

  it('rejects primaryColor with non-hex characters', () => {
    const result = brandingSchema.safeParse({ ...valid, primaryColor: '#GGGGGG' });
    expect(result.success).toBe(false);
  });

  it('rejects empty secondaryColor', () => {
    const result = brandingSchema.safeParse({ ...valid, secondaryColor: '' });
    expect(result.success).toBe(false);
  });

  it('rejects empty displayFont', () => {
    const result = brandingSchema.safeParse({ ...valid, displayFont: '' });
    expect(result.success).toBe(false);
  });

  it('rejects empty bodyFont', () => {
    const result = brandingSchema.safeParse({ ...valid, bodyFont: '' });
    expect(result.success).toBe(false);
  });

  it('rejects empty logoFile', () => {
    const result = brandingSchema.safeParse({ ...valid, logoFile: '' });
    expect(result.success).toBe(false);
  });

  it('rejects empty wordmarkText', () => {
    const result = brandingSchema.safeParse({ ...valid, wordmarkText: '' });
    expect(result.success).toBe(false);
  });

  it('accepts both uppercase and lowercase hex colors', () => {
    expect(brandingSchema.safeParse({ ...valid, primaryColor: '#abcdef' }).success).toBe(true);
    expect(brandingSchema.safeParse({ ...valid, primaryColor: '#ABCDEF' }).success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// contactSchema — 9 tests
// ---------------------------------------------------------------------------

describe('contactSchema', () => {
  const valid = {
    phone: '+91-6301406645',
    primaryEmail: 'accounts@rapidcircuitry.com',
    ceoEmail: 'aditya@rapidcircuitry.com',
    website: 'https://www.rapidcircuitry.com',
  };

  it('accepts a fully valid contact payload', () => {
    expect(contactSchema.safeParse(valid).success).toBe(true);
  });

  it('accepts phone without hyphen separator', () => {
    expect(contactSchema.safeParse({ ...valid, phone: '+916301406645' }).success).toBe(true);
  });

  it('rejects phone not starting with +91', () => {
    const result = contactSchema.safeParse({ ...valid, phone: '+1-6301406645' });
    expect(result.success).toBe(false);
  });

  it('rejects phone with wrong digit count (9 digits instead of 10)', () => {
    const result = contactSchema.safeParse({ ...valid, phone: '+91-630140664' });
    expect(result.success).toBe(false);
  });

  it('rejects invalid primaryEmail', () => {
    const result = contactSchema.safeParse({ ...valid, primaryEmail: 'not-an-email' });
    expect(result.success).toBe(false);
  });

  it('rejects invalid ceoEmail', () => {
    const result = contactSchema.safeParse({ ...valid, ceoEmail: 'aditya@' });
    expect(result.success).toBe(false);
  });

  it('rejects website that is not a URL', () => {
    const result = contactSchema.safeParse({ ...valid, website: 'not-a-url' });
    expect(result.success).toBe(false);
  });

  it('rejects website without protocol', () => {
    const result = contactSchema.safeParse({ ...valid, website: 'www.rapidcircuitry.com' });
    expect(result.success).toBe(false);
  });

  it('accepts http:// website URL', () => {
    expect(
      contactSchema.safeParse({ ...valid, website: 'http://www.rapidcircuitry.com' }).success,
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// defaultsSchema — 16 tests
// ---------------------------------------------------------------------------

describe('defaultsSchema', () => {
  const valid = {
    paymentTermsDays: 30,
    proformaValidityDays: 15,
    quotationValidityDays: 30,
    sacCode: '998314',
    gstRates: {
      services: 18 as const,
      goods: 18 as const,
      exportZeroRated: 0 as const,
    },
  };

  it('accepts a fully valid defaults payload', () => {
    expect(defaultsSchema.safeParse(valid).success).toBe(true);
  });

  it('accepts paymentTermsDays of 0 (immediate payment)', () => {
    expect(defaultsSchema.safeParse({ ...valid, paymentTermsDays: 0 }).success).toBe(true);
  });

  it('rejects paymentTermsDays above 365', () => {
    expect(defaultsSchema.safeParse({ ...valid, paymentTermsDays: 366 }).success).toBe(false);
  });

  it('rejects paymentTermsDays below 0', () => {
    expect(defaultsSchema.safeParse({ ...valid, paymentTermsDays: -1 }).success).toBe(false);
  });

  it('rejects non-integer paymentTermsDays', () => {
    expect(defaultsSchema.safeParse({ ...valid, paymentTermsDays: 30.5 }).success).toBe(false);
  });

  it('rejects proformaValidityDays of 0', () => {
    expect(defaultsSchema.safeParse({ ...valid, proformaValidityDays: 0 }).success).toBe(false);
  });

  it('rejects proformaValidityDays above 90', () => {
    expect(defaultsSchema.safeParse({ ...valid, proformaValidityDays: 91 }).success).toBe(false);
  });

  it('rejects quotationValidityDays of 0', () => {
    expect(defaultsSchema.safeParse({ ...valid, quotationValidityDays: 0 }).success).toBe(false);
  });

  it('rejects quotationValidityDays above 90', () => {
    expect(defaultsSchema.safeParse({ ...valid, quotationValidityDays: 91 }).success).toBe(false);
  });

  it('rejects sacCode shorter than 6 digits', () => {
    expect(defaultsSchema.safeParse({ ...valid, sacCode: '99831' }).success).toBe(false);
  });

  it('rejects sacCode longer than 6 digits', () => {
    expect(defaultsSchema.safeParse({ ...valid, sacCode: '9983140' }).success).toBe(false);
  });

  it('rejects sacCode containing letters', () => {
    expect(defaultsSchema.safeParse({ ...valid, sacCode: '99831A' }).success).toBe(false);
  });

  it('accepts all valid GST rate values for services', () => {
    for (const rate of [0, 5, 12, 18, 28] as const) {
      expect(
        defaultsSchema.safeParse({
          ...valid,
          gstRates: { ...valid.gstRates, services: rate },
        }).success,
      ).toBe(true);
    }
  });

  it('rejects invalid GST rate 15 for services', () => {
    expect(
      defaultsSchema.safeParse({
        ...valid,
        gstRates: { ...valid.gstRates, services: 15 },
      }).success,
    ).toBe(false);
  });

  it('rejects invalid GST rate 3 for goods', () => {
    expect(
      defaultsSchema.safeParse({
        ...valid,
        gstRates: { ...valid.gstRates, goods: 3 },
      }).success,
    ).toBe(false);
  });

  it('rejects exportZeroRated !== 0', () => {
    expect(
      defaultsSchema.safeParse({
        ...valid,
        gstRates: { ...valid.gstRates, exportZeroRated: 5 },
      }).success,
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// companySchema — 8 tests
// ---------------------------------------------------------------------------

describe('companySchema', () => {
  const valid = {
    legalEntity: {
      name: 'Caropet Technologies Private Limited',
      tradeName: 'RAPID CIRCUITRY',
      type: 'Private Limited Company',
      cin: 'U74999TG2021PTC150690',
      pan: 'AAJCC4328F',
    },
    registeredAddress: {
      line1: '6-3-628/7/1, Anand Nagar Colony',
      city: 'Hyderabad',
      state: 'Telangana',
      stateCode: '36',
      country: 'India',
      pincode: '500004',
    },
  };

  it('accepts a fully valid company payload', () => {
    expect(companySchema.safeParse(valid).success).toBe(true);
  });

  it('accepts payload without optional cin and pan', () => {
    const result = companySchema.safeParse({
      ...valid,
      legalEntity: { name: 'Test Co', type: 'Pvt Ltd' },
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid CIN format', () => {
    expect(
      companySchema.safeParse({
        ...valid,
        legalEntity: { ...valid.legalEntity, cin: 'INVALID' },
      }).success,
    ).toBe(false);
  });

  it('rejects invalid PAN format', () => {
    expect(
      companySchema.safeParse({
        ...valid,
        legalEntity: { ...valid.legalEntity, pan: 'INVALID' },
      }).success,
    ).toBe(false);
  });

  it('rejects pincode shorter than 6 digits', () => {
    expect(
      companySchema.safeParse({
        ...valid,
        registeredAddress: { ...valid.registeredAddress, pincode: '50000' },
      }).success,
    ).toBe(false);
  });

  it('rejects stateCode with non-digit characters', () => {
    expect(
      companySchema.safeParse({
        ...valid,
        registeredAddress: { ...valid.registeredAddress, stateCode: 'TG' },
      }).success,
    ).toBe(false);
  });

  it('rejects stateCode with 3 digits (must be exactly 2)', () => {
    expect(
      companySchema.safeParse({
        ...valid,
        registeredAddress: { ...valid.registeredAddress, stateCode: '036' },
      }).success,
    ).toBe(false);
  });

  it('rejects empty legal entity name', () => {
    expect(
      companySchema.safeParse({
        ...valid,
        legalEntity: { ...valid.legalEntity, name: '' },
      }).success,
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// sectionSchemas discriminator — 5 tests
// ---------------------------------------------------------------------------

describe('sectionSchemas', () => {
  it('exports a schema entry for every section in SETTINGS_SECTIONS', () => {
    for (const section of SETTINGS_SECTIONS) {
      expect(sectionSchemas[section]).toBeDefined();
    }
  });

  it('SETTINGS_SECTIONS contains exactly 6 expected keys', () => {
    const expected = ['banking', 'gst', 'branding', 'contact', 'defaults', 'company'];
    expect(SETTINGS_SECTIONS).toHaveLength(expected.length);
    for (const key of expected) {
      expect(SETTINGS_SECTIONS).toContain(key);
    }
  });

  it('sectionSchemas.banking accepts valid banking data', () => {
    expect(
      sectionSchemas.banking.safeParse({
        accountName: 'Test Account',
        bankName: 'Test Bank',
        accountNumber: '123456',
        ifsc: 'TEST0123456',
        accountType: 'Current',
      }).success,
    ).toBe(true);
  });

  it('sectionSchemas.gst accepts minimal valid gst data', () => {
    expect(sectionSchemas.gst.safeParse({ eInvoiceApplicable: false }).success).toBe(true);
  });

  it('sectionSchemas.branding rejects invalid hex primaryColor', () => {
    expect(
      sectionSchemas.branding.safeParse({
        primaryColor: 'bad',
        secondaryColor: '#000000',
        displayFont: 'Inter',
        bodyFont: 'Inter',
        logoFile: 'https://example.com/logo.png',
        wordmarkText: 'RC',
      }).success,
    ).toBe(false);
  });
});
