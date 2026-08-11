import { z } from 'zod';

/** Reject calendar rollovers such as 2026-02-31, not just malformed strings. */
const isoCalendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be a valid ISO date (YYYY-MM-DD)')
  .refine((value) => {
    const [year = 0, month = 0, day = 0] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, 'Date must be a real calendar date');

/**
 * Pure Zod schemas for the sales document (quotation / proforma / tax invoice).
 *
 * Lives in /server/schemas/* (NOT /server/actions/*) so unit tests can import
 * these schemas without dragging in `next-auth`, `next/server`, `server-only`,
 * or the Drizzle client.
 *
 * Pattern mirrors /server/schemas/customer.ts — no auth, no db, no server-only.
 */

// ---------------------------------------------------------------------------
// GST rate enum — only the five valid CGST slab rates
// ---------------------------------------------------------------------------
export const GST_RATES = [0, 5, 12, 18, 28] as const;
export type GstRate = (typeof GST_RATES)[number];

/**
 * Accepts any `number` and validates it is one of the five Indian GST slabs.
 *
 * NOTE: We deliberately use a non-narrowing `.refine` (no type predicate) so
 * both the input and inferred-output types stay as `number`. This keeps the
 * inferred form-payload type compatible with UI components that bind `<select>`
 * elements producing plain numbers, and keeps downstream pure-math code
 * (`computeLineGst`) free of literal-union casting.
 */
export const gstRateSchema = z
  .number()
  .refine((rate) => (GST_RATES as readonly number[]).includes(rate), {
    message: 'GST rate must be one of 0, 5, 12, 18, or 28',
  });

// ---------------------------------------------------------------------------
// Doc type enum — mirrors app_sales_doc_type pg enum
// ---------------------------------------------------------------------------
export const salesDocTypeSchema = z.enum([
  'quotation',
  'proforma',
  'tax_invoice',
  'credit_note',
  'debit_note',
]);
export type SalesDocType = z.infer<typeof salesDocTypeSchema>;

// ---------------------------------------------------------------------------
// Doc status enum — mirrors app_sales_doc_status pg enum
// ---------------------------------------------------------------------------
export const salesDocStatusSchema = z.enum([
  'draft',
  'sent',
  'accepted',
  'rejected',
  'expired',
  'advance_received',
  'submitted',
  'cancelled',
]);
export type SalesDocStatus = z.infer<typeof salesDocStatusSchema>;

// ---------------------------------------------------------------------------
// Place-of-supply kind enum — mirrors app_pos_kind pg enum
// ---------------------------------------------------------------------------
export const posKindSchema = z.enum([
  'intra_state',
  'inter_state',
  'export_with_lut',
  'export_with_igst',
  'sez',
]);
export type PosKind = z.infer<typeof posKindSchema>;

// ---------------------------------------------------------------------------
// Line item schema
// ---------------------------------------------------------------------------
export const salesDocLineInputSchema = z.object({
  /** Optional reference to app_item master; omit for free-text lines */
  itemId: z.string().uuid().optional(),
  /**
   * Optional display-only item name carried from the form (UI lookup writes
   * the selected item's name into a hidden field for re-rendering).
   * Not persisted; backend reads itemId for the canonical link.
   */
  itemName: z.string().optional(),
  /** Customer-facing description; may override item master description */
  description: z
    .string()
    .min(1, 'Description is required')
    .max(500, 'Description must not exceed 500 characters'),
  /** HSN code (goods) or SAC code (services) */
  hsnSac: z.string().min(1, 'HSN/SAC code is required'),
  /** Quantity — must be strictly positive */
  qty: z
    .number({ invalid_type_error: 'Quantity must be a number' })
    .positive('Quantity must be greater than 0'),
  /** Unit rate before GST — zero allowed (nil-rated / free line) */
  unitRate: z
    .number({ invalid_type_error: 'Unit rate must be a number' })
    .min(0, 'Unit rate must be ≥ 0'),
  /** GST rate percentage; must be one of the five valid slabs */
  gstRate: gstRateSchema,
});

export type SalesDocLineInput = z.infer<typeof salesDocLineInputSchema>;

// ---------------------------------------------------------------------------
// Sales doc header + lines input schema (what the form submits).
// orgId is NOT in this schema — injected server-side from the session.
// ---------------------------------------------------------------------------
export const salesDocInputSchema = z.object({
  /** UUID of the billed organization */
  organizationId: z.string().uuid('Organization ID must be a valid UUID'),
  /** UUID of the contact the document is addressed to (required) */
  contactId: z.string().uuid('A contact is required'),
  /** Document type */
  type: salesDocTypeSchema,
  /** ISO date string — e.g. "2026-05-09" */
  docDate: isoCalendarDateSchema,
  /** Optional expiry / validity date */
  validUntil: isoCalendarDateSchema.optional(),
  /** Free-text notes printed on the document */
  notes: z.string().max(2000).optional(),
  /** At least one line item required */
  lines: z.array(salesDocLineInputSchema).min(1, 'At least one line item is required'),
});

export type SalesDocInput = z.infer<typeof salesDocInputSchema>;

// ---------------------------------------------------------------------------
// Status transition schema (used by transitionStatus action)
// ---------------------------------------------------------------------------
export const statusTransitionSchema = z.object({
  docId: z.string().uuid(),
  newStatus: salesDocStatusSchema,
});

export type StatusTransition = z.infer<typeof statusTransitionSchema>;

// ---------------------------------------------------------------------------
// Record payment schema (used by recordSalesDocPayment action)
// ---------------------------------------------------------------------------
export const recordPaymentSchema = z.object({
  /** Payment amount — must be a positive number */
  amount: z.number().positive('Payment amount must be greater than 0'),
  /** ISO date string — e.g. "2026-05-09" */
  paymentDate: isoCalendarDateSchema,
  /** Payment method — e.g. bank_transfer, upi, cheque, cash, other */
  method: z.string().optional(),
  /** Payment reference / UTR / cheque number */
  reference: z.string().optional(),
});

export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
