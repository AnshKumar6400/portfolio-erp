import { validateGstin } from '@rapidcircuitry/gst';
import { z } from 'zod';

export const addressSchema = z.object({
  line1: z.string().min(1, 'Address line 1 is required'),
  line2: z.string().optional(),
  city: z.string().min(1, 'City is required'),
  stateCode: z.string().regex(/^\d{2}$/, 'State code must be 2 digits'),
  pincode: z.string().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
  country: z.string().default('India'),
});

/** State code from a valid GSTIN, else the billing state code. */
export function derivePlaceOfSupply(gstin: string | undefined, billingStateCode: string): string {
  if (gstin) {
    const r = validateGstin(gstin);
    if (r.valid) return r.parts.stateCode;
  }
  return billingStateCode;
}

const gstinField = z
  .string()
  .optional()
  .refine((v) => !v || validateGstin(v).valid, 'Invalid GSTIN');

const panField = z
  .string()
  .optional()
  .transform((v) => (v === '' ? undefined : v))
  .pipe(
    z
      .string()
      .regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Invalid PAN format')
      .optional(),
  );

export const organizationInputSchema = z.object({
  legalName: z.string().min(1, 'Legal name is required').max(255),
  tradeName: z.string().max(255).optional(),
  gstin: gstinField,
  pan: panField,
  billingAddress: addressSchema,
  // Shipping address is only a real address when it differs from billing. When
  // `sameAsBilling` is true (the default), its fields are irrelevant and must NOT
  // be validated — otherwise the empty-string placeholders the form carries would
  // fail `min(1)`/regex even though the fields are hidden. When the user opts into
  // a distinct shipping address, validate it fully.
  shippingAddress: z
    .object({
      sameAsBilling: z.boolean().default(true),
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
    }),
  isCustomer: z.boolean().default(false),
  isSupplier: z.boolean().default(false),
  // customer terms
  creditLimit: z.number().min(0).default(0),
  paymentTermsDays: z.number().int().min(0).max(365).default(30),
  // supplier terms
  msme: z.boolean().default(false),
  udyamRegistration: z.string().max(32).optional(),
  defaultTdsSection: z
    .enum(['194C', '194J', '194Q', '194I', '194H', '194O', 'none'])
    .default('none'),
  supplierPaymentTermsDays: z.number().int().min(0).max(365).default(45),
  bankAccountName: z.string().max(255).optional(),
  bankAccountNumber: z.string().max(32).optional(),
  bankIfsc: z.string().max(16).optional(),
  notes: z.string().max(2000).optional(),
});

export type OrganizationInput = z.infer<typeof organizationInputSchema>;
