import { z } from 'zod';

export const contactInputSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  email: z
    .string()
    .optional()
    .transform((v) => (v === '' ? undefined : v))
    .pipe(z.string().email('Invalid email address').optional()),
  phone: z.string().max(32).optional(),
  designation: z.string().max(128).optional(),
  isPrimary: z.boolean().default(false),
});

export type ContactInput = z.infer<typeof contactInputSchema>;
