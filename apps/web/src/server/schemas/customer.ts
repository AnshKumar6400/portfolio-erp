import { validateGstin } from '@rapidcircuitry/gst';
import { z } from 'zod';

/**
 * Pure Zod schemas for the customer master.
 *
 * Lives in /server/schemas/* (NOT /server/actions/*) so unit tests can
 * import the schemas without dragging in `next-auth`, `next/server`,
 * `server-only`, or the Drizzle client.
 */

const addressSchema = z.object({
  line1: z.string().min(1, 'Address line 1 is required'),
  line2: z.string().optional(),
  city: z.string().min(1, 'City is required'),
  stateCode: z.string().regex(/^\d{2}$/, 'State code must be 2 digits'),
  pincode: z.string().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
  country: z.string().default('India'),
});

// Shipping address is only a real address when it differs from billing. When
// `sameAsBilling` is true, its fields are irrelevant and must NOT be validated —
// otherwise the empty-string placeholders the form carries would fail
// `min(1)`/regex even though the fields are hidden (the bug fixed in the org
// schema). When the user opts into a distinct shipping address, validate fully.
const shippingAddressSchema = z
  .object({
    sameAsBilling: z.boolean().default(false),
    line1: z.string().optional(),
    line2: z.string().optional(),
    city: z.string().optional(),
    stateCode: z.string().optional(),
    pincode: z.string().optional(),
    country: z.string().optional(),
  })
  .optional()
  .superRefine((val, ctx) => {
    if (!val || val.sameAsBilling) return;
    const result = addressSchema.safeParse(val);
    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: issue.path, message: issue.message });
      }
    }
  });

export const customerInputSchema = z.object({
  legalName: z.string().min(1, 'Legal name is required').max(255),
  tradeName: z.string().max(255).optional(),
  gstin: z
    .string()
    .optional()
    .refine(
      (val) => !val || validateGstin(val).valid,
      (val) => ({
        message: val
          ? (() => {
              const r = validateGstin(val);
              return r.valid ? '' : r.message;
            })()
          : '',
      }),
    ),
  pan: z
    .string()
    .regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Invalid PAN format')
    .optional()
    .or(z.literal('')),
  billingAddress: addressSchema,
  shippingAddress: shippingAddressSchema,
  primaryEmail: z.string().email('Invalid email address').optional().or(z.literal('')),
  phone: z.string().optional(),
  creditLimit: z.number().min(0, 'Credit limit must be ≥ 0').default(0),
  paymentTermsDays: z.number().int().min(0).max(365).default(30),
  /** orgId is injected server-side, not from the form */
  orgId: z.string().uuid(),
});

export type CustomerInput = z.infer<typeof customerInputSchema>;
