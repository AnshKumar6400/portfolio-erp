import { z } from 'zod';

/**
 * Pure Zod schemas for Company Settings sections.
 *
 * No auth, no DB, no server-only imports — safe for unit tests and client
 * bundle alike. Follows the same pattern as schemas/customer.ts.
 *
 * Each schema validates only the fields that are writable for that section.
 */

// ---------------------------------------------------------------------------
// Shared primitives
// ---------------------------------------------------------------------------

const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Must be a 6-digit hex colour (e.g. #10B981)');

const ifscSchema = z
  .string()
  .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC code (e.g. KKBK0007461)');

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be an ISO date (YYYY-MM-DD)');

const e164PhoneSchema = z
  .string()
  .regex(/^\+91-?\d{10}$/, 'Must be E.164 format starting with +91');

const gstRateEnum = z.union(
  [z.literal(0), z.literal(5), z.literal(12), z.literal(18), z.literal(28)],
  { errorMap: () => ({ message: 'GST rate must be one of 0, 5, 12, 18, 28' }) },
);

// ---------------------------------------------------------------------------
// Banking section
// ---------------------------------------------------------------------------

export const bankingSchema = z.object({
  accountName: z.string().min(1, 'Account name is required').max(255),
  bankName: z.string().min(1, 'Bank name is required').max(255),
  accountNumber: z
    .string()
    .regex(/^[a-zA-Z0-9]{1,20}$/, 'Account number must be alphanumeric and ≤20 characters'),
  ifsc: ifscSchema,
  accountType: z.enum(['Current', 'Savings', 'EEFC', 'CC', 'OD'], {
    errorMap: () => ({ message: 'Account type must be Current, Savings, EEFC, CC, or OD' }),
  }),
  branch: z.string().max(255).optional(),
  swift: z
    .string()
    .regex(/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/, 'Invalid SWIFT/BIC code')
    .optional()
    .or(z.literal('')),
});

export type BankingInput = z.infer<typeof bankingSchema>;

// ---------------------------------------------------------------------------
// GST — only writable fields; read-only fields (gstin, stateCode, etc.) are
// intentionally excluded so the action cannot overwrite them.
// ---------------------------------------------------------------------------

export const gstWriteableSchema = z
  .object({
    lutArn: z.string().max(64).optional().or(z.literal('')),
    lutValidFrom: isoDateSchema.nullable().optional(),
    lutValidTo: isoDateSchema.nullable().optional(),
    eInvoiceApplicable: z.boolean().nullable().optional(),
  })
  .refine(
    (data) => {
      if (data.lutValidFrom && data.lutValidTo) {
        return data.lutValidFrom <= data.lutValidTo;
      }
      return true;
    },
    {
      message: 'LUT valid-to must be on or after valid-from',
      path: ['lutValidTo'],
    },
  );

export type GstWriteableInput = z.infer<typeof gstWriteableSchema>;

// ---------------------------------------------------------------------------
// Branding section
// ---------------------------------------------------------------------------

export const brandingSchema = z.object({
  primaryColor: hexColorSchema,
  secondaryColor: hexColorSchema,
  accentColor: hexColorSchema.optional().or(z.literal('')),
  displayFont: z.string().min(1, 'Display font is required').max(64),
  bodyFont: z.string().min(1, 'Body font is required').max(64),
  logoFile: z.string().min(1, 'Logo file path or URL is required').max(1024),
  wordmarkText: z.string().min(1, 'Wordmark text is required').max(128),
  subtitleText: z.string().max(255).optional().or(z.literal('')),
});

export type BrandingInput = z.infer<typeof brandingSchema>;

// ---------------------------------------------------------------------------
// Contact section
// ---------------------------------------------------------------------------

export const contactSchema = z.object({
  phone: e164PhoneSchema,
  primaryEmail: z.string().email('Invalid primary email address'),
  ceoEmail: z.string().email('Invalid CEO email address'),
  website: z.string().url('Invalid website URL'),
});

export type ContactInput = z.infer<typeof contactSchema>;

// ---------------------------------------------------------------------------
// Defaults section
// ---------------------------------------------------------------------------

export const defaultsSchema = z.object({
  paymentTermsDays: z
    .number()
    .int('Must be a whole number of days')
    .min(0, 'Cannot be negative')
    .max(365, 'Cannot exceed 365 days'),
  proformaValidityDays: z
    .number()
    .int('Must be a whole number of days')
    .min(1, 'Must be at least 1 day')
    .max(90, 'Cannot exceed 90 days'),
  quotationValidityDays: z
    .number()
    .int('Must be a whole number of days')
    .min(1, 'Must be at least 1 day')
    .max(90, 'Cannot exceed 90 days'),
  sacCode: z.string().regex(/^\d{6}$/, 'SAC code must be exactly 6 digits'),
  gstRates: z.object({
    services: gstRateEnum,
    goods: gstRateEnum,
    exportZeroRated: z.literal(0, {
      errorMap: () => ({ message: 'Export zero-rated must be 0%' }),
    }),
  }),
});

export type DefaultsInput = z.infer<typeof defaultsSchema>;

// ---------------------------------------------------------------------------
// Company section — legal entity + address
// ---------------------------------------------------------------------------

export const companySchema = z.object({
  legalEntity: z.object({
    name: z.string().min(1, 'Legal name is required').max(255),
    tradeName: z.string().max(255).optional().or(z.literal('')),
    type: z.string().min(1).max(128),
    cin: z
      .string()
      .regex(/^[ULF]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/, 'Invalid CIN format')
      .optional()
      .or(z.literal('')),
    pan: z
      .string()
      .regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Invalid PAN format')
      .optional()
      .or(z.literal('')),
  }),
  registeredAddress: z.object({
    line1: z.string().min(1, 'Address line 1 is required').max(255),
    line2: z.string().max(255).optional().or(z.literal('')),
    city: z.string().min(1, 'City is required').max(128),
    state: z.string().min(1, 'State is required').max(128),
    stateCode: z.string().regex(/^\d{2}$/, 'State code must be 2 digits'),
    country: z.string().min(1).max(64).default('India'),
    pincode: z.string().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
  }),
});

export type CompanyInput = z.infer<typeof companySchema>;

// ---------------------------------------------------------------------------
// Section discriminator — used by the Server Action to select the right schema
// ---------------------------------------------------------------------------

export const SETTINGS_SECTIONS = [
  'banking',
  'gst',
  'branding',
  'contact',
  'defaults',
  'company',
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export const sectionSchemas = {
  banking: bankingSchema,
  gst: gstWriteableSchema,
  branding: brandingSchema,
  contact: contactSchema,
  defaults: defaultsSchema,
  company: companySchema,
} as const satisfies Record<SettingsSection, z.ZodTypeAny>;
