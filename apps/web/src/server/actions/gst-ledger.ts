'use server';

import { appGstLedgerSnapshot } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { parseGstLedger } from '@/lib/gst-ledger';
import { ADMIN_ROLES } from '@/lib/roles';
import { readXlsxGrid } from '@/server/xlsx';
import { revalidatePath } from 'next/cache';

const ROLES = ADMIN_ROLES;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_BYTES = 5 * 1024 * 1024;

export interface ImportGstLedgerResult {
  id: string;
  asOf: string;
  cashTotal: number;
  creditTotal: number;
  liabilityTotal: number;
  ledgerCount: number;
}

/** Import a GST-portal "Ledger Details" .xlsx snapshot (manual, replaces the API). */
export async function importGstLedger(formData: FormData): Promise<ImportGstLedgerResult> {
  const session = await requireRole(ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) throw new Error('Choose the GST ledger file');
  if (file.size > MAX_BYTES) throw new Error('File is too large (max 5 MB)');

  const asOf = String(formData.get('asOf') ?? '');
  if (!DATE_RE.test(asOf)) throw new Error('Pick the date these balances are as of');
  const gstinRaw = String(formData.get('gstin') ?? '').trim();
  const note = String(formData.get('note') ?? '').trim();

  let snapshot: ReturnType<typeof parseGstLedger>;
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    snapshot = parseGstLedger(readXlsxGrid(buf));
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `Could not read the file — ${err.message}`
        : 'Could not read the GST ledger file',
    );
  }

  const [row] = await db
    .insert(appGstLedgerSnapshot)
    .values({
      orgId,
      asOf,
      gstin: gstinRaw || null,
      source: 'portal_xls',
      fileName: file.name.slice(0, 255),
      cashBalance: String(snapshot.cashTotal),
      creditBalance: String(snapshot.creditTotal),
      liabilityBalance: String(snapshot.liabilityTotal),
      balances: snapshot.balances,
      note: note || null,
      uploadedBy: session.user.id,
    })
    .returning({ id: appGstLedgerSnapshot.id });

  if (!row) throw new Error('Could not save the snapshot');
  revalidatePath('/finance/gst-returns');

  return {
    id: row.id,
    asOf,
    cashTotal: snapshot.cashTotal,
    creditTotal: snapshot.creditTotal,
    liabilityTotal: snapshot.liabilityTotal,
    ledgerCount: snapshot.balances.length,
  };
}
