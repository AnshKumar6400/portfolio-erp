import 'server-only';

import { appGstLedgerSnapshot } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import type { LedgerBalance } from '@/lib/gst-ledger';
import { desc, eq } from 'drizzle-orm';

/**
 * The latest GST-portal position imported from the portal's "Ledger Details"
 * export. Resilient: returns null if migration 0030 isn't applied yet or no
 * snapshot has been uploaded.
 */

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;

export interface GstLedgerSnapshotRow {
  id: string;
  asOf: string;
  gstin: string | null;
  fileName: string | null;
  note: string | null;
  uploadedAt: string;
  cashBalance: number;
  creditBalance: number;
  liabilityBalance: number;
  balances: LedgerBalance[];
}

export async function getLatestGstLedger(): Promise<GstLedgerSnapshotRow | null> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  try {
    const [row] = await db
      .select({
        id: appGstLedgerSnapshot.id,
        asOf: appGstLedgerSnapshot.asOf,
        gstin: appGstLedgerSnapshot.gstin,
        fileName: appGstLedgerSnapshot.fileName,
        note: appGstLedgerSnapshot.note,
        createdAt: appGstLedgerSnapshot.createdAt,
        cashBalance: appGstLedgerSnapshot.cashBalance,
        creditBalance: appGstLedgerSnapshot.creditBalance,
        liabilityBalance: appGstLedgerSnapshot.liabilityBalance,
        balances: appGstLedgerSnapshot.balances,
      })
      .from(appGstLedgerSnapshot)
      .where(eq(appGstLedgerSnapshot.orgId, orgId))
      .orderBy(desc(appGstLedgerSnapshot.asOf), desc(appGstLedgerSnapshot.createdAt))
      .limit(1);
    if (!row) return null;
    return {
      id: row.id,
      asOf: row.asOf,
      gstin: row.gstin,
      fileName: row.fileName,
      note: row.note,
      uploadedAt: row.createdAt.toISOString(),
      cashBalance: num(row.cashBalance),
      creditBalance: num(row.creditBalance),
      liabilityBalance: num(row.liabilityBalance),
      balances: Array.isArray(row.balances) ? (row.balances as LedgerBalance[]) : [],
    };
  } catch {
    return null;
  }
}
