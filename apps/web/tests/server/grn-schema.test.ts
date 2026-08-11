import { grnInputSchema } from '@/server/schemas/grn';
import { describe, expect, it } from 'vitest';

const poId = '11111111-1111-1111-1111-111111111111';
const firstLineId = '22222222-2222-2222-2222-222222222222';

describe('grnInputSchema', () => {
  it('accepts a receipt with distinct PO lines', () => {
    expect(
      grnInputSchema.safeParse({
        poId,
        grnDate: '2026-07-20',
        lines: [
          { poLineId: firstLineId, receivedQty: 3 },
          { poLineId: '33333333-3333-3333-3333-333333333333', receivedQty: 2 },
        ],
      }).success,
    ).toBe(true);
  });

  it('rejects a duplicated PO line rather than double-posting it', () => {
    const result = grnInputSchema.safeParse({
      poId,
      grnDate: '2026-07-20',
      lines: [
        { poLineId: firstLineId, receivedQty: 3 },
        { poLineId: firstLineId, receivedQty: 2 },
      ],
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['lines', 1, 'poLineId']);
    }
  });
});
