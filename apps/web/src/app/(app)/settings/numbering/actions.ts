'use server';

import { appDocumentSequence } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const updateSchema = z.object({
  orgId: z.string().uuid(),
  docType: z.string().min(1),
  fy: z.string().regex(/^\d{4}-\d{2}$/, 'FY must be in format YYYY-YY'),
  prefix: z.string().min(1, 'Prefix is required').max(16),
  nextSeq: z.number().int().min(1, 'Next sequence must be at least 1'),
  padding: z.number().int().min(3).max(6),
});

type UpdateResult = { ok: true } | { ok: false; error: string };

export async function updateSequence(
  orgId: string,
  docType: string,
  fy: string,
  prefix: string,
  nextSeq: number,
  padding: number,
): Promise<UpdateResult> {
  await requireRole(['ceo']);

  const parsed = updateSchema.safeParse({ orgId, docType, fy, prefix, nextSeq, padding });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.map((i) => i.message).join('; ') };
  }

  const { orgId: validOrgId, docType: validDocType, fy: validFy, ...fields } = parsed.data;

  // Scope the manual edit to the non client-scoped sentinel counter
  // (client_id = all-zero UUID, period_month = 0). Client-scoped series
  // (sales docs) reset per client per month and are not hand-edited here —
  // this prevents an edit from mass-overwriting every client's counter.
  await db
    .update(appDocumentSequence)
    .set(fields)
    .where(
      and(
        eq(appDocumentSequence.orgId, validOrgId),
        eq(appDocumentSequence.docType, validDocType),
        eq(appDocumentSequence.fy, validFy),
        eq(appDocumentSequence.clientCode, ''),
        eq(appDocumentSequence.periodMonth, 0),
      ),
    );

  revalidatePath('/settings/numbering');
  return { ok: true };
}
