import { vendorBillInputSchema, vendorBillLineSchema } from '@/server/schemas/vendor-bill';
import { describe, expect, it } from 'vitest';

const validLine = {
  description: 'Resistor 10k 0603',
  hsnSac: '8533',
  qty: 100,
  unitRate: 0.5,
  gstRate: 18 as const,
};

const validInput = {
  organizationId: '11111111-1111-1111-1111-111111111111',
  billNumber: 'VB-2026-0001',
  billDate: '2026-05-01',
  dueDate: '2026-05-31',
  notes: 'Monthly components',
  lines: [validLine],
};

describe('vendorBillInputSchema', () => {
  it('accepts a valid input', () => {
    const result = vendorBillInputSchema.safeParse(validInput);
    expect(result.success).toBe(true);
  });

  it('fails when dueDate is before billDate', () => {
    const result = vendorBillInputSchema.safeParse({
      ...validInput,
      billDate: '2026-05-15',
      dueDate: '2026-05-10',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors[0]?.path).toContain('dueDate');
    }
  });

  it('fails when billNumber is empty', () => {
    const result = vendorBillInputSchema.safeParse({
      ...validInput,
      billNumber: '',
    });
    expect(result.success).toBe(false);
  });

  it('fails when organizationId is missing', () => {
    const { organizationId: _omit, ...rest } = validInput;
    const result = vendorBillInputSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });
});

describe('vendorBillLineSchema', () => {
  it('rejects gstRate of 25 (not in enum)', () => {
    const result = vendorBillLineSchema.safeParse({
      ...validLine,
      gstRate: 25,
    });
    expect(result.success).toBe(false);
  });

  it('rejects qty of 0', () => {
    const result = vendorBillLineSchema.safeParse({
      ...validLine,
      qty: 0,
    });
    expect(result.success).toBe(false);
  });
});
