import { z } from 'zod';

export const purchaseOrderLineSchema = z.object({
  itemId: z.string().uuid().optional(),
  description: z.string().min(1, 'Description is required'),
  hsnSac: z.string().min(4, 'HSN/SAC must be at least 4 characters'),
  qty: z.number().positive('Qty must be positive'),
});

export const purchaseOrderInputSchema = z.object({
  organizationId: z.string().uuid('Supplier (organization) is required'),
  contactId: z.string().uuid().optional(),
  docDate: z.string().min(1, 'Document date is required'),
  expectedDeliveryDate: z.string().optional(),
  notes: z.string().optional(),
  lines: z.array(purchaseOrderLineSchema).min(1, 'At least one line item is required'),
});

export type PurchaseOrderLineInput = z.infer<typeof purchaseOrderLineSchema>;
export type PurchaseOrderInput = z.infer<typeof purchaseOrderInputSchema>;
