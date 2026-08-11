import 'server-only';

import { appOrganization, appVendorBill } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, eq, gte, notInArray, sql } from 'drizzle-orm';

/**
 * Accounts-payable cash-out planner & DPO — a per-supplier, per-bill ageing
 * drill-down assembled from open vendor bills (the AP mirror of receivables).
 *
 * Honest conventions (consistent with the finance report):
 *  - Payables use each bill's GST-inclusive `total` net of the `paidAmount`
 *    recorded against it (what we still owe the supplier).
 *  - A bill is OPEN while its status is not 'paid'/'cancelled' and more than
 *    ₹0.50 remains outstanding.
 *  - Vendor bills carry an explicit `dueDate`, so ageing runs from the due date:
 *    "overdue" means past due, bucketed by how many days late.
 */

const DAY_MS = 86_400_000;

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;
const r2 = (n: number): number => Math.round(n * 100) / 100;
async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

export type ApBucketKey = 'notDue' | 'd30' | 'd60' | 'd90' | 'd90plus';

const BUCKET_LABELS: Record<ApBucketKey, string> = {
  notDue: 'Not yet due',
  d30: '1–30 days overdue',
  d60: '31–60 days overdue',
  d90: '61–90 days overdue',
  d90plus: '90+ days overdue',
};

function bucketOf(overdueDays: number): ApBucketKey {
  if (overdueDays <= 0) return 'notDue';
  if (overdueDays <= 30) return 'd30';
  if (overdueDays <= 60) return 'd60';
  if (overdueDays <= 90) return 'd90';
  return 'd90plus';
}

export interface PayableBill {
  id: string;
  billNumber: string;
  supplierName: string;
  dueDate: string;
  daysToDue: number;
  overdueDays: number;
  bucket: ApBucketKey;
  outstanding: number;
}

export interface PayableSupplier {
  id: string;
  name: string;
  outstanding: number;
  notDue: number;
  overdue: number;
  mostOverdueDays: number;
  billCount: number;
  earliestDue: string;
  buckets: Record<ApBucketKey, number>;
}

export interface PayablesReport {
  generatedAt: string;
  totalPayable: number;
  notDueValue: number;
  overdueValue: number;
  overdueCount: number;
  dueNext7: number;
  dueNext30: number;
  dpo: number;
  buckets: Array<{ key: ApBucketKey; label: string; amount: number; count: number }>;
  suppliers: PayableSupplier[];
  bills: PayableBill[];
}

const ZERO_BUCKETS = (): Record<ApBucketKey, number> => ({
  notDue: 0,
  d30: 0,
  d60: 0,
  d90: 0,
  d90plus: 0,
});

export async function getPayables(): Promise<PayablesReport> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const now = new Date();
  const trail365 = new Date(now.getTime() - 365 * DAY_MS);

  const [billRows, purchases365Row] = await Promise.all([
    safe(
      db
        .select({
          id: appVendorBill.id,
          billNumber: appVendorBill.billNumber,
          supplierId: appVendorBill.organizationId,
          legalName: appOrganization.legalName,
          tradeName: appOrganization.tradeName,
          billDate: appVendorBill.billDate,
          dueDate: appVendorBill.dueDate,
          total: appVendorBill.total,
          paidAmount: appVendorBill.paidAmount,
          status: appVendorBill.status,
        })
        .from(appVendorBill)
        .innerJoin(appOrganization, eq(appVendorBill.organizationId, appOrganization.id))
        .where(
          and(
            eq(appVendorBill.orgId, orgId),
            notInArray(appVendorBill.status, ['paid', 'cancelled']),
          ),
        ),
      [],
    ),
    safe(
      db
        .select({ v: sql<string>`coalesce(sum(${appVendorBill.subtotal}), 0)` })
        .from(appVendorBill)
        .where(
          and(
            eq(appVendorBill.orgId, orgId),
            notInArray(appVendorBill.status, ['cancelled']),
            gte(appVendorBill.billDate, trail365),
          ),
        ),
      [],
    ),
  ]);

  const openBills: PayableBill[] = [];
  const suppliers = new Map<string, PayableSupplier>();
  let totalPayable = 0;
  let notDueValue = 0;
  let overdueValue = 0;
  let overdueCount = 0;
  let dueNext7 = 0;
  let dueNext30 = 0;
  const bucketTotals = ZERO_BUCKETS();
  const bucketCounts: Record<ApBucketKey, number> = ZERO_BUCKETS();

  for (const row of billRows) {
    const outstanding = r2(num(row.total) - num(row.paidAmount));
    if (outstanding <= 0.5) continue;

    const dueDate = new Date(row.dueDate);
    const daysToDue = Math.floor((dueDate.getTime() - now.getTime()) / DAY_MS);
    const overdueDays = Math.max(0, -daysToDue);
    const bucket = bucketOf(overdueDays);
    const supplierName = row.tradeName || row.legalName;

    openBills.push({
      id: row.id,
      billNumber: row.billNumber,
      supplierName,
      dueDate: dueDate.toISOString(),
      daysToDue,
      overdueDays,
      bucket,
      outstanding,
    });

    totalPayable += outstanding;
    bucketTotals[bucket] = r2(bucketTotals[bucket] + outstanding);
    bucketCounts[bucket] += 1;
    if (bucket === 'notDue') {
      notDueValue += outstanding;
    } else {
      overdueValue += outstanding;
      overdueCount += 1;
    }
    if (daysToDue >= 0 && daysToDue <= 7) dueNext7 += outstanding;
    if (daysToDue >= 0 && daysToDue <= 30) dueNext30 += outstanding;

    let supplier = suppliers.get(row.supplierId);
    if (!supplier) {
      supplier = {
        id: row.supplierId,
        name: supplierName,
        outstanding: 0,
        notDue: 0,
        overdue: 0,
        mostOverdueDays: 0,
        billCount: 0,
        earliestDue: dueDate.toISOString(),
        buckets: ZERO_BUCKETS(),
      };
      suppliers.set(row.supplierId, supplier);
    }
    supplier.outstanding = r2(supplier.outstanding + outstanding);
    supplier.buckets[bucket] = r2(supplier.buckets[bucket] + outstanding);
    supplier.billCount += 1;
    supplier.mostOverdueDays = Math.max(supplier.mostOverdueDays, overdueDays);
    if (bucket === 'notDue') supplier.notDue = r2(supplier.notDue + outstanding);
    else supplier.overdue = r2(supplier.overdue + outstanding);
    if (dueDate.getTime() < new Date(supplier.earliestDue).getTime()) {
      supplier.earliestDue = dueDate.toISOString();
    }
  }

  // Worklist: most urgent / overdue first (soonest due date).
  openBills.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  const supplierList = [...suppliers.values()].sort((a, b) => b.outstanding - a.outstanding);

  const purchases365 = num(purchases365Row[0]?.v);
  const dpo = purchases365 > 0 ? Math.round((Math.max(totalPayable, 0) / purchases365) * 365) : 0;

  const buckets = (Object.keys(BUCKET_LABELS) as ApBucketKey[]).map((k) => ({
    key: k,
    label: BUCKET_LABELS[k],
    amount: r2(bucketTotals[k]),
    count: bucketCounts[k],
  }));

  return {
    generatedAt: now.toISOString(),
    totalPayable: r2(totalPayable),
    notDueValue: r2(notDueValue),
    overdueValue: r2(overdueValue),
    overdueCount,
    dueNext7: r2(dueNext7),
    dueNext30: r2(dueNext30),
    dpo,
    buckets,
    suppliers: supplierList,
    bills: openBills,
  };
}
