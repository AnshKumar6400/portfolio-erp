import { z } from 'zod';
import { type Result, err, ok } from '../types/common';

/**
 * IRN cancellation payload per NIC IRP.
 *
 * Constraints:
 *   - Cancellation must be filed within 24h of generation.
 *   - reason: 1=Duplicate, 2=Data entry mistake, 3=Order cancelled, 4=Other.
 *   - remarks: 2..255 chars.
 */

export const CANCEL_REASONS = {
  DUPLICATE: '1',
  DATA_ENTRY_MISTAKE: '2',
  ORDER_CANCELLED: '3',
  OTHER: '4',
} as const;

export type CancelReasonCode = (typeof CANCEL_REASONS)[keyof typeof CANCEL_REASONS];

export const CancelPayloadSchema = z.object({
  Irn: z.string().length(64),
  CnlRsn: z.enum(['1', '2', '3', '4']),
  CnlRem: z.string().min(2).max(255),
});

export type CancelPayload = z.infer<typeof CancelPayloadSchema>;

export interface BuildCancelInput {
  irn: string;
  reason: CancelReasonCode;
  remarks: string;
}

export function buildCancelPayload(input: BuildCancelInput): Result<CancelPayload, string> {
  const parsed = CancelPayloadSchema.safeParse({
    Irn: input.irn,
    CnlRsn: input.reason,
    CnlRem: input.remarks,
  });
  if (!parsed.success) return err(`cancel payload invalid: ${parsed.error.message}`);
  return ok(parsed.data);
}
