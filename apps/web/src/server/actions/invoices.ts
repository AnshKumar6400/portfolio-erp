'use server';

import { requireRole } from '@/lib/auth';
import { frappe } from '@/lib/frappe-client';
import { logger } from '@/lib/logger';
import { MANAGER_ROLES } from '@/lib/roles';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const lineSchema = z.object({
  itemCode: z.string().optional(),
  description: z.string().min(1),
  qty: z.number().positive(),
  rate: z.number().nonnegative(),
  hsnSac: z.string().optional(),
  gstRate: z.number().min(0).max(28).default(18),
  uom: z.string().default('Nos'),
});

const createInvoiceSchema = z.object({
  customerRef: z.string().min(1),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  placeOfSupply: z.string().min(1),
  lines: z.array(lineSchema).min(1),
  notes: z.string().optional(),
  projectId: z.string().uuid().optional(),
});

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;

export async function createInvoiceAction(input: CreateInvoiceInput) {
  const session = await requireRole(MANAGER_ROLES);
  const data = createInvoiceSchema.parse(input);

  try {
    const result = await frappe.create('Sales Invoice', {
      customer: data.customerRef,
      posting_date: data.invoiceDate,
      due_date: data.dueDate,
      place_of_supply: data.placeOfSupply,
      remarks: data.notes,
      project: data.projectId,
      items: data.lines.map((l) => ({
        item_code: l.itemCode,
        description: l.description,
        qty: l.qty,
        rate: l.rate,
        gst_hsn_code: l.hsnSac,
        uom: l.uom,
      })),
    });

    revalidatePath('/(app)/invoices');
    logger.info('Invoice created', { actor: session.user.id });
    return { ok: true as const, data: result };
  } catch (err) {
    logger.error('createInvoice failed', { error: err });
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}
