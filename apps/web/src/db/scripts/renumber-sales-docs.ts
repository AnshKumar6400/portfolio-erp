/**
 * ONE-TIME migration: renumber existing sales documents into the new
 * per-client-per-month format  PREFIX/INITIALS/FY2/MON/SEQ  (e.g. RC/UB/26/Jun/001).
 *
 * Scope: quotation, proforma, tax_invoice, credit_note, debit_note.
 *        Purchase orders are NOT touched (they keep PO/FY/SEQ).
 *
 * For each (doc_type, customer, FY, calendar-month) group, documents are ordered
 * by docDate then createdAt and assigned 001, 002, … The old number is preserved
 * in the audit log (action "sales_doc.renumbered") for reversibility, and the
 * app_document_sequence counters are rebuilt so future allocations continue.
 *
 * Run the DDL migration 0011 FIRST (adds client_id + period_month).
 *
 * Usage:
 *   pnpm -C apps/web exec bash -c 'set -a; source .env.local; set +a; \
 *     tsx src/db/scripts/renumber-sales-docs.ts [--dry-run]'
 *
 * --dry-run prints the planned changes without writing anything.
 *
 * ⚠️  Renumbering issued tax invoices is legally sensitive under GST. Only run
 *     this on pre-production / demo data, and take a DB backup first.
 */
import { appAuditLog, appDocumentSequence, appSalesDoc } from '@/db/schema';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { asc, inArray } from 'drizzle-orm';

const ORG_ID = '4f62ee3f-3726-4392-bb05-f2c40a4871b8';
const DRY_RUN = process.argv.includes('--dry-run');

const SCOPED_TYPES = ['quotation', 'proforma', 'tax_invoice', 'credit_note', 'debit_note'] as const;
type ScopedType = (typeof SCOPED_TYPES)[number];

const PREFIX: Record<ScopedType, string> = {
  quotation: 'QT',
  proforma: 'PI',
  tax_invoice: 'RC',
  credit_note: 'CN',
  debit_note: 'DN',
};

const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const PADDING = 3;

// ── pure helpers (mirror document-sequence.ts; inlined to avoid `server-only`) ──
function fyString(d: Date): string {
  const m = d.getMonth() + 1;
  const start = m >= 4 ? d.getFullYear() : d.getFullYear() - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}
function fyShort(d: Date): string {
  const m = d.getMonth() + 1;
  const start = m >= 4 ? d.getFullYear() : d.getFullYear() - 1;
  return String(start).slice(-2);
}
function deriveClientInitials(name: string): string {
  const words = (name ?? '')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  let ini = '';
  if (words.length === 1) ini = (words[0] ?? '').slice(0, 2);
  else if (words.length >= 2) ini = `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}`;
  return `${ini}XX`.slice(0, 2);
}

async function run() {
  const docs = await db
    .select()
    .from(appSalesDoc)
    .where(inArray(appSalesDoc.type, [...SCOPED_TYPES]))
    .orderBy(asc(appSalesDoc.docDate), asc(appSalesDoc.createdAt), asc(appSalesDoc.id));

  logger.info(`Renumber: ${docs.length} sales documents in scope${DRY_RUN ? ' (dry-run)' : ''}`);

  // group key → running sequence
  const seqByGroup = new Map<string, number>();
  // sequence-table state to rebuild: groupKey → { type, fy, clientCode, month, next }
  const seqRows = new Map<
    string,
    { type: ScopedType; fy: string; clientCode: string; month: number; next: number }
  >();

  const updates: Array<{ id: string; oldNumber: string; newNumber: string }> = [];

  for (const doc of docs) {
    const type = doc.type as ScopedType;
    const date = doc.docDate instanceof Date ? doc.docDate : new Date(doc.docDate);
    const month = date.getMonth() + 1;
    const fy = doc.fy || fyString(date);
    const name = (doc.customerSnapshot as { legalName?: string } | null)?.legalName ?? '';
    // Key on the client CODE (initials), so the visible series is unique even
    // when two different customers reduce to the same initials.
    const clientCode = deriveClientInitials(name);

    const groupKey = `${type}|${clientCode}|${fy}|${month}`;
    const seq = (seqByGroup.get(groupKey) ?? 0) + 1;
    seqByGroup.set(groupKey, seq);

    const newNumber = `${PREFIX[type]}/${clientCode}/${fyShort(date)}/${MONTH_ABBR[date.getMonth()]}/${String(seq).padStart(PADDING, '0')}`;
    updates.push({ id: doc.id, oldNumber: doc.docNumber, newNumber });
    seqRows.set(groupKey, { type, fy, clientCode, month, next: seq + 1 });
  }

  // Report
  for (const u of updates) logger.info(`  ${u.oldNumber}  →  ${u.newNumber}`);

  if (DRY_RUN) {
    logger.info('Dry-run complete — no changes written.');
    return;
  }

  await db.transaction(async (tx) => {
    for (const u of updates) {
      await tx
        .update(appSalesDoc)
        .set({ docNumber: u.newNumber, updatedAt: new Date() })
        .where(inArray(appSalesDoc.id, [u.id]));

      await tx.insert(appAuditLog).values({
        orgId: ORG_ID,
        userId: null,
        action: 'sales_doc.renumbered',
        entityType: 'sales_doc',
        entityId: u.id,
        metadata: {},
        beforeJson: { docNumber: u.oldNumber },
        afterJson: { docNumber: u.newNumber },
      });
    }

    // Rebuild the per-(client, month) sequence counters.
    for (const row of seqRows.values()) {
      await tx
        .insert(appDocumentSequence)
        .values({
          orgId: ORG_ID,
          docType: row.type,
          fy: row.fy,
          clientCode: row.clientCode,
          periodMonth: row.month,
          prefix: PREFIX[row.type],
          nextSeq: row.next,
          padding: PADDING,
        })
        .onConflictDoUpdate({
          target: [
            appDocumentSequence.orgId,
            appDocumentSequence.docType,
            appDocumentSequence.fy,
            appDocumentSequence.clientCode,
            appDocumentSequence.periodMonth,
          ],
          set: {
            nextSeq: row.next,
            prefix: PREFIX[row.type],
            padding: PADDING,
            updatedAt: new Date(),
          },
        });
    }
  });

  logger.info(
    `Renumber complete: ${updates.length} documents updated, ${seqRows.size} sequence rows rebuilt.`,
  );
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    logger.error('Renumber failed', { error: err instanceof Error ? err.message : String(err) });
    process.exit(1);
  });
