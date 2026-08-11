import { itemInputSchema } from '@/server/schemas/item';
import { describe, expect, it } from 'vitest';

// ---------------------------------------------------------------------------
// itemInputSchema — unit tests
// ---------------------------------------------------------------------------

describe('itemInputSchema', () => {
  // ── Valid baseline ────────────────────────────────────────────────────────

  it('accepts a fully valid service item', () => {
    const result = itemInputSchema.safeParse({
      name: 'PCB Design Service',
      type: 'service',
      hsnSac: '998314',
      defaultRate: 50000,
      gstRate: 18,
      businessUnit: 'DESIGN',
      description: 'Full-stack PCB design and layout',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a fully valid product item', () => {
    const result = itemInputSchema.safeParse({
      name: 'FR4 Bare Board',
      code: 'FR4-BARE',
      type: 'product',
      hsnSac: '85340000',
      defaultRate: 1200,
      gstRate: 18,
      businessUnit: 'EMS',
    });
    expect(result.success).toBe(true);
  });

  it('accepts gstRate of 0 (export / zero-rated)', () => {
    const result = itemInputSchema.safeParse({
      name: 'Export Service',
      type: 'service',
      hsnSac: '998314',
      defaultRate: 0,
      gstRate: 0,
      businessUnit: 'CONSULTING',
    });
    expect(result.success).toBe(true);
  });

  // ── Code field (auto-derive path) ─────────────────────────────────────────

  it('allows code to be omitted (auto-derive path)', () => {
    const result = itemInputSchema.safeParse({
      name: 'IoT Consulting',
      type: 'service',
      hsnSac: '998314',
      defaultRate: 10000,
      gstRate: 18,
      businessUnit: 'CONSULTING',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.code).toBeUndefined();
    }
  });

  it('accepts an explicitly provided code', () => {
    const result = itemInputSchema.safeParse({
      name: 'IoT Consulting',
      code: 'IOT-CONSULT',
      type: 'service',
      hsnSac: '998314',
      defaultRate: 10000,
      gstRate: 18,
      businessUnit: 'CONSULTING',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.code).toBe('IOT-CONSULT');
    }
  });

  it('rejects a code longer than 64 characters', () => {
    const result = itemInputSchema.safeParse({
      name: 'Test',
      code: 'A'.repeat(65),
      type: 'product',
      hsnSac: '8534',
      defaultRate: 100,
      gstRate: 18,
      businessUnit: 'EMS',
    });
    expect(result.success).toBe(false);
  });

  // ── HSN / SAC validation (4, 6, 8-digit HSN; 6-digit SAC) ────────────────

  it('accepts a 4-digit HSN code', () => {
    const result = itemInputSchema.safeParse({
      name: 'PCB',
      type: 'product',
      hsnSac: '8534',
      defaultRate: 1000,
      gstRate: 18,
      businessUnit: 'EMS',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a 6-digit HSN code', () => {
    const result = itemInputSchema.safeParse({
      name: 'PCB Assembly',
      type: 'product',
      hsnSac: '853710',
      defaultRate: 5000,
      gstRate: 18,
      businessUnit: 'EMS',
    });
    expect(result.success).toBe(true);
  });

  it('accepts an 8-digit HSN code', () => {
    const result = itemInputSchema.safeParse({
      name: 'PCB Bare Board',
      type: 'product',
      hsnSac: '85340000',
      defaultRate: 500,
      gstRate: 18,
      businessUnit: 'EMS',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a 6-digit SAC code starting with 99', () => {
    const result = itemInputSchema.safeParse({
      name: 'Design Service',
      type: 'service',
      hsnSac: '998314',
      defaultRate: 20000,
      gstRate: 18,
      businessUnit: 'DESIGN',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a 5-digit code (invalid HSN length)', () => {
    const result = itemInputSchema.safeParse({
      name: 'Test',
      type: 'service',
      hsnSac: '99831',
      defaultRate: 100,
      gstRate: 18,
      businessUnit: 'DESIGN',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path[0] === 'hsnSac');
      expect(issue).toBeDefined();
    }
  });

  it('rejects a 7-digit code (invalid HSN length)', () => {
    const result = itemInputSchema.safeParse({
      name: 'Test',
      type: 'product',
      hsnSac: '8534000',
      defaultRate: 100,
      gstRate: 18,
      businessUnit: 'EMS',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an HSN code containing non-digit characters', () => {
    const result = itemInputSchema.safeParse({
      name: 'Test',
      type: 'product',
      hsnSac: '853A',
      defaultRate: 100,
      gstRate: 18,
      businessUnit: 'EMS',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an empty hsnSac', () => {
    const result = itemInputSchema.safeParse({
      name: 'Test',
      type: 'service',
      hsnSac: '',
      defaultRate: 100,
      gstRate: 18,
      businessUnit: 'DESIGN',
    });
    expect(result.success).toBe(false);
  });

  // ── GST rate validation ───────────────────────────────────────────────────

  it('accepts all valid GST rates: 0, 5, 12, 18, 28', () => {
    for (const rate of [0, 5, 12, 18, 28]) {
      const result = itemInputSchema.safeParse({
        name: 'Test',
        type: 'service',
        hsnSac: '998314',
        defaultRate: 1000,
        gstRate: rate,
        businessUnit: 'DESIGN',
      });
      expect(result.success, `Expected gstRate ${rate} to be valid`).toBe(true);
    }
  });

  it('rejects gstRate of 10 (not in allowed set)', () => {
    const result = itemInputSchema.safeParse({
      name: 'Test',
      type: 'service',
      hsnSac: '998314',
      defaultRate: 1000,
      gstRate: 10,
      businessUnit: 'CONSULTING',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path[0] === 'gstRate');
      expect(issue).toBeDefined();
    }
  });

  it('rejects gstRate of 100', () => {
    const result = itemInputSchema.safeParse({
      name: 'Test',
      type: 'service',
      hsnSac: '998314',
      defaultRate: 1000,
      gstRate: 100,
      businessUnit: 'DESIGN',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-numeric gstRate', () => {
    const result = itemInputSchema.safeParse({
      name: 'Test',
      type: 'service',
      hsnSac: '998314',
      defaultRate: 1000,
      gstRate: 'eighteen',
      businessUnit: 'DESIGN',
    });
    expect(result.success).toBe(false);
  });

  // ── defaultRate validation ────────────────────────────────────────────────

  it('accepts defaultRate of 0', () => {
    const result = itemInputSchema.safeParse({
      name: 'Free consultation',
      type: 'service',
      hsnSac: '998314',
      defaultRate: 0,
      gstRate: 18,
      businessUnit: 'CONSULTING',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a negative defaultRate', () => {
    const result = itemInputSchema.safeParse({
      name: 'Test',
      type: 'service',
      hsnSac: '998314',
      defaultRate: -1,
      gstRate: 18,
      businessUnit: 'DESIGN',
    });
    expect(result.success).toBe(false);
  });

  // ── Required field checks ─────────────────────────────────────────────────

  it('rejects an empty name', () => {
    const result = itemInputSchema.safeParse({
      name: '',
      type: 'service',
      hsnSac: '998314',
      defaultRate: 1000,
      gstRate: 18,
      businessUnit: 'DESIGN',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid type string', () => {
    const result = itemInputSchema.safeParse({
      name: 'Test',
      type: 'goods',
      hsnSac: '998314',
      defaultRate: 1000,
      gstRate: 18,
      businessUnit: 'DESIGN',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid businessUnit', () => {
    const result = itemInputSchema.safeParse({
      name: 'Test',
      type: 'service',
      hsnSac: '998314',
      defaultRate: 1000,
      gstRate: 18,
      businessUnit: 'SALES',
    });
    expect(result.success).toBe(false);
  });
});
