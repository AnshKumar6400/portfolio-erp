import 'server-only';

import { db } from '@/db';
import { appDocumentSequence } from '@/db/schema';
import type { SalesDocType } from '@/server/document-sequence';
import { and, eq } from 'drizzle-orm';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SequenceRow {
  orgId: string;
  docType: string;
  fy: string;
  /** Client code (initials) for client-scoped counters; '' for non-scoped. */
  clientCode: string;
  /** Calendar month (1-12) for client-scoped counters; 0 for non-scoped. */
  periodMonth: number;
  prefix: string;
  nextSeq: number;
  padding: number;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// Read-only queries
// ---------------------------------------------------------------------------

/**
 * List every sequence row for the given org, optionally filtered by FY.
 * Returns rows ordered by docType then fy ascending.
 */
export async function listSequences(orgId: string, fy?: string): Promise<SequenceRow[]> {
  const conditions = fy
    ? and(eq(appDocumentSequence.orgId, orgId), eq(appDocumentSequence.fy, fy))
    : eq(appDocumentSequence.orgId, orgId);

  const rows = await db
    .select()
    .from(appDocumentSequence)
    .where(conditions)
    .orderBy(
      appDocumentSequence.docType,
      appDocumentSequence.fy,
      appDocumentSequence.clientCode,
      appDocumentSequence.periodMonth,
    );

  return rows.map((r: typeof appDocumentSequence.$inferSelect) => ({
    orgId: r.orgId,
    docType: r.docType,
    fy: r.fy,
    clientCode: r.clientCode,
    periodMonth: r.periodMonth,
    prefix: r.prefix,
    nextSeq: r.nextSeq,
    padding: r.padding,
    updatedAt: r.updatedAt,
  }));
}

/**
 * Fetch a single sequence row for `(orgId, docType, fy)`.
 * Returns `null` when no document has been allocated yet for that combination.
 */
export async function getSequence(
  orgId: string,
  docType: SalesDocType,
  fy: string,
): Promise<SequenceRow | null> {
  const rows = await db
    .select()
    .from(appDocumentSequence)
    .where(
      and(
        eq(appDocumentSequence.orgId, orgId),
        eq(appDocumentSequence.docType, docType),
        eq(appDocumentSequence.fy, fy),
      ),
    )
    .limit(1);

  const r = rows[0];
  if (!r) return null;

  return {
    orgId: r.orgId,
    docType: r.docType,
    fy: r.fy,
    clientCode: r.clientCode,
    periodMonth: r.periodMonth,
    prefix: r.prefix,
    nextSeq: r.nextSeq,
    padding: r.padding,
    updatedAt: r.updatedAt,
  };
}
