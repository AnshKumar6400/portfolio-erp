import { z } from 'zod';

/**
 * Goods Receipt Note (GRN) input schema.
 *
 * GRNs always tie back to a single approved Purchase Order; each line in the
 * GRN must reference a PO line and supply the qty actually received. Partial
 * receipts are allowed (received < ordered) — the PO status moves to
 * `partially_received` until cumulative received qty matches the ordered qty.
 */
export const grnLineSchema = z.object({
  poLineId: z.string().uuid('PO line id must be a valid UUID'),
  receivedQty: z.number().positive('Received qty must be positive'),
});

export const grnInputSchema = z
  .object({
    poId: z.string().uuid('PO id is required'),
    grnDate: z.string().min(1, 'GRN date is required'),
    lines: z.array(grnLineSchema).min(1, 'At least one line must be received'),
    notes: z.string().optional(),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    for (const [index, line] of value.lines.entries()) {
      if (seen.has(line.poLineId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lines', index, 'poLineId'],
          message: 'Each purchase-order line can only appear once in a GRN',
        });
      }
      seen.add(line.poLineId);
    }
  });

export type GrnLineInput = z.infer<typeof grnLineSchema>;
export type GrnInput = z.infer<typeof grnInputSchema>;
