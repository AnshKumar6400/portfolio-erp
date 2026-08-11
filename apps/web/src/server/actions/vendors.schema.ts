import { validateGstin } from '@rapidcircuitry/gst';
import { z } from 'zod';

export const addressSchema = z.object({
  line1: z.string().min(1, 'Address line 1 is required'),
  line2: z.string().optional(),
  city: z.string().min(1, 'City is required'),
  state: z.string().min(1, 'State is required'),
  stateCode: z.string().regex(/^\d{2}$/, 'State code must be 2 digits'),
  pincode: z.string().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
  country: z.string().default('India'),
});

export type AddressInput = z.infer<typeof addressSchema>;

const _bankSchema = z
  .object({
    bankAccountName: z.string().optional(),
    bankAccountNumber: z.string().optional(),
    bankIfsc: z
      .string()
      .regex(
        /^[A-Z]{4}0[A-Z0-9]{6}$/,
        'IFSC must be 4 letters + 0 + 6 alphanumeric (e.g. HDFC0001234)',
      )
      .optional(),
  })
  .refine(
    (b) => {
      const filled = [b.bankAccountName, b.bankAccountNumber, b.bankIfsc].filter(Boolean).length;
      return filled === 0 || filled === 3;
    },
    {
      message:
        'Provide all three bank fields (account name, account number, IFSC) or leave all blank',
      path: ['bankAccountName'],
    },
  );

export const vendorInputSchema = z
  .object({
    legalName: z.string().min(1, 'Legal name is required').max(255),
    tradeName: z.string().max(255).optional(),
    gstin: z
      .string()
      .optional()
      .refine(
        (v) => {
          if (!v || v.trim() === '') return true;
          return validateGstin(v.trim()).valid;
        },
        { message: 'Invalid GSTIN — check format and checksum' },
      ),
    pan: z
      .string()
      .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'Invalid PAN format')
      .optional()
      .or(z.literal('')),
    msme: z.boolean().default(false),
    udyamRegistration: z.string().max(32).optional(),
    defaultTdsSection: z
      .enum(['194C', '194J', '194Q', '194I', '194H', '194O', 'none'])
      .default('none'),
    paymentTermsDays: z.number().int().min(0).max(180).default(30),
    billingAddress: addressSchema,
    primaryEmail: z.string().email('Invalid email').optional().or(z.literal('')),
    phone: z.string().max(32).optional(),
    bankAccountName: z.string().optional(),
    bankAccountNumber: z.string().optional(),
    bankIfsc: z
      .string()
      .regex(
        /^[A-Z]{4}0[A-Z0-9]{6}$/,
        'IFSC must be 4 letters + 0 + 6 alphanumeric (e.g. HDFC0001234)',
      )
      .optional()
      .or(z.literal('')),
  })
  .refine(
    (d) => {
      if (d.msme && (!d.udyamRegistration || d.udyamRegistration.trim() === '')) {
        return false;
      }
      return true;
    },
    {
      message: 'Udyam registration number is required for MSME vendors',
      path: ['udyamRegistration'],
    },
  )
  .refine(
    (d) => {
      const filled = [d.bankAccountName, d.bankAccountNumber, d.bankIfsc].filter(
        (v) => v && v.trim() !== '',
      ).length;
      return filled === 0 || filled === 3;
    },
    {
      message:
        'Provide all three bank fields (account name, account number, IFSC) or leave all blank',
      path: ['bankAccountName'],
    },
  );

export type VendorInput = z.infer<typeof vendorInputSchema>;

export type VendorActionResult = { ok: true; id: string } | { ok: false; error: string };
