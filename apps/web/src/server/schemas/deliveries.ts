import { z } from 'zod';

export const deliveryLineSchema = z.object({
  itemId: z.string().uuid().optional(),
  description: z.string().min(1, 'Description is required'),
  hsnSac: z.string().min(4, 'HSN/SAC must be at least 4 characters'),
  qty: z.number().positive('Qty must be positive'),
  unit: z.string().min(1, 'Unit is required'),
  rate: z.number().nonnegative().optional(),
});

export const createDeliverySchema = z.object({
  direction: z.enum(['outbound', 'inbound']),
  refDocType: z.enum(['sales_doc', 'purchase_order']),
  refDocId: z.string().uuid('Linked document is required'),
  refDocNumber: z.string().min(1),
  toFromName: z.string().min(1, 'Party name is required'),
  toFromAddress: z.string().optional(),
  docDate: z.string().min(1, 'Date is required'),
  vehicleNumber: z.string().optional(),
  transporterName: z.string().optional(),
  eWayBillNumber: z.string().optional(),
  notes: z.string().optional(),
  lines: z.array(deliveryLineSchema).min(1, 'At least one line item is required'),
});

export const markDeliveredSchema = z.object({
  deliveredAt: z.string().min(1, 'Delivery date is required'),
  receivedBy: z.string().min(1, 'Recipient name is required'),
  proofAttachmentPath: z.string().optional(),
});

export type CreateDeliveryInput = z.infer<typeof createDeliverySchema>;
export type MarkDeliveredInput = z.infer<typeof markDeliveredSchema>;
export type DeliveryLineInput = z.infer<typeof deliveryLineSchema>;
