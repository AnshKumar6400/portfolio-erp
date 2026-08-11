/**
 * Pure Zod input schemas for document-sequence operations.
 * No server-only import — safe to use in tests and shared validation contexts.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Shared enum
// ---------------------------------------------------------------------------

export const salesDocTypeSchema = z.enum([
  'quotation',
  'proforma',
  'tax_invoice',
  'credit_note',
  'debit_note',
  'purchase_order',
  'delivery_challan',
  'receipt',
  'export_invoice',
]);

export type SalesDocTypeSchema = z.infer<typeof salesDocTypeSchema>;

// ---------------------------------------------------------------------------
// allocateDocumentNumber input
// ---------------------------------------------------------------------------

export const allocateArgsSchema = z.object({
  /** UUID of the organisation. */
  orgId: z.string().uuid({ message: 'orgId must be a valid UUID' }),

  /** Document type discriminator. */
  docType: salesDocTypeSchema,

  /**
   * Optional override for "today".
   * Accepts a Date object or an ISO-8601 string that Zod coerces to Date.
   * Defaults to server-side today (Asia/Kolkata) when absent.
   */
  on: z.coerce.date().optional(),

  /** Customer name — used to derive the 2-letter client code/initials (client-scoped types). */
  clientName: z.string().optional(),
});

export type AllocateArgsInput = z.infer<typeof allocateArgsSchema>;

// ---------------------------------------------------------------------------
// listSequences input
// ---------------------------------------------------------------------------

const FY_REGEX = /^\d{4}-\d{2}$/;

export const listSequencesArgsSchema = z.object({
  orgId: z.string().uuid({ message: 'orgId must be a valid UUID' }),

  /**
   * Optional FY filter in "YYYY-YY" form (e.g. "2026-27").
   * Omit to retrieve all FYs for the org.
   */
  fy: z
    .string()
    .regex(FY_REGEX, { message: 'fy must match "YYYY-YY" (e.g. "2026-27")' })
    .optional(),
});

export type ListSequencesArgsInput = z.infer<typeof listSequencesArgsSchema>;

// ---------------------------------------------------------------------------
// getSequence input
// ---------------------------------------------------------------------------

export const getSequenceArgsSchema = z.object({
  orgId: z.string().uuid({ message: 'orgId must be a valid UUID' }),
  docType: salesDocTypeSchema,
  fy: z.string().regex(FY_REGEX, { message: 'fy must match "YYYY-YY" (e.g. "2026-27")' }),
});

export type GetSequenceArgsInput = z.infer<typeof getSequenceArgsSchema>;
