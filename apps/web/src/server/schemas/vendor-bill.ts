import { z } from 'zod';

export const vendorBillLineSchema = z.object({
  description: z.string().min(1, 'Description is required'),
  hsnSac: z.string().min(4, 'HSN/SAC must be at least 4 characters'),
  qty: z.number().positive('Quantity must be greater than zero'),
  unitRate: z.number().positive('Unit rate must be greater than zero'),
  gstRate: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18), z.literal(28)]),
});

export type VendorBillLineInput = z.infer<typeof vendorBillLineSchema>;

export const vendorBillInputSchema = z
  .object({
    organizationId: z.string().uuid('Supplier (organization) ID must be a UUID'),
    contactId: z.string().uuid().optional(),
    billNumber: z
      .string()
      .min(1, 'Bill number is required')
      .max(64, 'Bill number must be 64 characters or fewer'),
    billDate: z.string().min(1, 'Bill date is required'),
    dueDate: z.string().min(1, 'Due date is required'),
    notes: z.string().optional(),
    poId: z.string().uuid().optional(),
    attachmentPath: z.string().max(255).optional(),
    lines: z.array(vendorBillLineSchema).min(1, 'At least one line item is required'),
  })
  .refine(
    (d) => {
      const bill = new Date(d.billDate);
      const due = new Date(d.dueDate);
      if (Number.isNaN(bill.getTime()) || Number.isNaN(due.getTime())) {
        return false;
      }
      return due.getTime() >= bill.getTime();
    },
    {
      message: 'Due date must be on or after the bill date',
      path: ['dueDate'],
    },
  );

export type VendorBillInput = z.infer<typeof vendorBillInputSchema>;
