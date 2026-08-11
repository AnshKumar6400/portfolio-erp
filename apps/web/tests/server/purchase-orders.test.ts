import { purchaseOrderInputSchema, purchaseOrderLineSchema } from '@/server/schemas/purchase-order';
import { describe, expect, it } from 'vitest';

const validLine = {
  description: 'PCB Fabrication',
  hsnSac: '8534',
  qty: 10,
};

const validInput = {
  organizationId: '11111111-1111-1111-1111-111111111111',
  docDate: '2026-05-10',
  lines: [validLine],
};

describe('purchaseOrderInputSchema', () => {
  it('accepts a valid input', () => {
    const result = purchaseOrderInputSchema.safeParse(validInput);
    expect(result.success).toBe(true);
  });

  it('rejects missing organizationId', () => {
    const { organizationId: _omit, ...rest } = validInput;
    void _omit;
    const result = purchaseOrderInputSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('rejects non-uuid organizationId', () => {
    const result = purchaseOrderInputSchema.safeParse({
      ...validInput,
      organizationId: 'not-a-uuid',
    });
    expect(result.success).toBe(false);
  });

  it('rejects qty <= 0', () => {
    const result = purchaseOrderInputSchema.safeParse({
      ...validInput,
      lines: [{ ...validLine, qty: 0 }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects negative qty', () => {
    const result = purchaseOrderInputSchema.safeParse({
      ...validInput,
      lines: [{ ...validLine, qty: -1 }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects empty lines array', () => {
    const result = purchaseOrderInputSchema.safeParse({
      ...validInput,
      lines: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects hsnSac shorter than 4 chars', () => {
    const result = purchaseOrderLineSchema.safeParse({
      ...validLine,
      hsnSac: '851',
    });
    expect(result.success).toBe(false);
  });

  it('accepts optional itemId as uuid', () => {
    const result = purchaseOrderLineSchema.safeParse({
      ...validLine,
      itemId: '22222222-2222-2222-2222-222222222222',
    });
    expect(result.success).toBe(true);
  });

  it('rejects itemId that is not a uuid', () => {
    const result = purchaseOrderLineSchema.safeParse({
      ...validLine,
      itemId: 'not-a-uuid',
    });
    expect(result.success).toBe(false);
  });
});
