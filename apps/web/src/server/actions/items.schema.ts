import { validateCode } from '@rapidcircuitry/gst';
import { z } from 'zod';

const GST_RATES = [0, 5, 12, 18, 28] as const;
type GstRate = (typeof GST_RATES)[number];

export const itemInputSchema = z.object({
  name: z.string().min(1).max(255),
  code: z.string().max(64).optional(),
  type: z.enum(['product', 'service']),
  hsnSac: z
    .string()
    .min(1, 'HSN/SAC is required')
    .refine((v) => validateCode(v, 'auto').ok, {
      message: 'HSN must be 4, 6, or 8 digits; SAC must be 6 digits',
    }),
  defaultRate: z.number().nonnegative('Rate must be ≥ 0'),
  gstRate: z.number().refine((v) => (GST_RATES as readonly number[]).includes(v as GstRate), {
    message: 'GST rate must be 0, 5, 12, 18, or 28',
  }),
  businessUnit: z.enum(['DESIGN', 'EMS', 'CONSULTING']),
  description: z.string().max(2000).optional(),
});

export type ItemInput = z.infer<typeof itemInputSchema>;
