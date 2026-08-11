import 'server-only';
import { appApproval, appSalesDoc, appVendorBill } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { pingIrp } from '@/lib/irp-client';
import { and, eq, gte, inArray, lt, notInArray, sql } from 'drizzle-orm';

/**
 * Dashboard tile queries — federated across Frappe (ledger) + app_* tables.
 * Each tile is independently cached and rendered with Suspense.
 */

export interface DashboardTile {
  label: string;
  value: number | string;
  delta?: number;
  hint?: string;
  format?: 'inr' | 'number' | 'percent' | 'text';
  asOf: string;
}

function monthStart(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export async function getCashPosition(): Promise<DashboardTile> {
  await auth();
  return {
    label: 'Cash',
    value: 0,
    format: 'inr',
    hint: 'Bank integration pending',
    asOf: new Date().toISOString(),
  };
}

export interface RevenuePoint {
  /** Short month label, e.g. "Jan". */
  label: string;
  total: number;
}

/**
 * Submitted-tax-invoice revenue per month for the last `months` months (gaps
 * filled with zero so the chart axis is continuous). Mirrors getMtdRevenue's
 * table/columns exactly. Wrapped in try/catch so a query failure degrades to an
 * empty series (the chart simply hides) rather than breaking the dashboard.
 */
export async function getRevenueTrend(months = 6): Promise<RevenuePoint[]> {
  try {
    const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
    const rows = await db
      .select({
        bucket: sql<string>`to_char(date_trunc('month', ${appSalesDoc.docDate}), 'YYYY-MM')`,
        total: sql<string>`coalesce(sum(${appSalesDoc.total}), 0)`,
      })
      .from(appSalesDoc)
      .where(
        and(
          eq(appSalesDoc.orgId, orgId),
          eq(appSalesDoc.type, 'tax_invoice'),
          eq(appSalesDoc.status, 'submitted'),
          gte(appSalesDoc.docDate, start),
        ),
      )
      .groupBy(sql`date_trunc('month', ${appSalesDoc.docDate})`)
      .orderBy(sql`date_trunc('month', ${appSalesDoc.docDate})`);

    const byBucket = new Map(rows.map((r) => [r.bucket, Number.parseFloat(r.total ?? '0')]));
    const out: RevenuePoint[] = [];
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      out.push({
        label: d.toLocaleDateString('en-IN', { month: 'short' }),
        total: byBucket.get(key) ?? 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function getMtdRevenue(): Promise<DashboardTile> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const start = monthStart();
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${appSalesDoc.total}), 0)` })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'tax_invoice'),
        eq(appSalesDoc.status, 'submitted'),
        gte(appSalesDoc.docDate, start),
      ),
    );
  return {
    label: 'MTD Revenue',
    value: Number.parseFloat(rows[0]?.total ?? '0'),
    format: 'inr',
    hint: 'Tax invoices submitted this calendar month',
    asOf: new Date().toISOString(),
  };
}

export async function getReceivables(): Promise<DashboardTile> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${appSalesDoc.total}), 0)` })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'tax_invoice'),
        eq(appSalesDoc.status, 'submitted'),
      ),
    );
  return {
    label: 'Receivables',
    value: Number.parseFloat(rows[0]?.total ?? '0'),
    format: 'inr',
    hint: 'Submitted tax invoices, all ages',
    asOf: new Date().toISOString(),
  };
}

export async function getPayables(): Promise<DashboardTile> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const rows = await db
    .select({ count: sql<string>`count(*)` })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'quotation'),
        eq(appSalesDoc.status, 'draft'),
      ),
    );
  return {
    label: 'Draft Quotations',
    value: Number.parseInt(rows[0]?.count ?? '0', 10),
    format: 'number',
    hint: 'Quotations in draft — vendor payables pending integration',
    asOf: new Date().toISOString(),
  };
}

export async function getGstLiability(): Promise<DashboardTile> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const start = monthStart();
  const rows = await db
    .select({
      liability: sql<string>`coalesce(sum(${appSalesDoc.igst} + ${appSalesDoc.cgst} + ${appSalesDoc.sgst}), 0)`,
    })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'tax_invoice'),
        eq(appSalesDoc.status, 'submitted'),
        gte(appSalesDoc.docDate, start),
      ),
    );
  return {
    label: 'GST Liability',
    value: Number.parseFloat(rows[0]?.liability ?? '0'),
    format: 'inr',
    hint: 'Output GST (IGST + CGST + SGST) on submitted invoices this month',
    asOf: new Date().toISOString(),
  };
}

export async function getWipValue(): Promise<DashboardTile> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const rows = await db
    .select({ count: sql<string>`count(*)` })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'proforma'),
        inArray(appSalesDoc.status, ['draft', 'sent']),
      ),
    );
  return {
    label: 'Pending Proformas',
    value: Number.parseInt(rows[0]?.count ?? '0', 10),
    format: 'number',
    hint: 'Proformas in draft or sent — BOM/WIP cost pending integration',
    asOf: new Date().toISOString(),
  };
}

export async function getPendingIrnItems(): Promise<DashboardTile> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const rows = await db
    .select({ count: sql<string>`count(*)` })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'tax_invoice'),
        eq(appSalesDoc.irnPending, true),
      ),
    );
  const count = Number.parseInt(rows[0]?.count ?? '0', 10);
  return {
    label: 'IRN Pending',
    value: count,
    format: 'number',
    hint:
      count > 0
        ? 'Tax invoices awaiting IRN from NIC IRP — retry runs every 5 min'
        : 'All tax invoices have IRNs',
    asOf: new Date().toISOString(),
  };
}

export async function getIrpHealth(): Promise<DashboardTile> {
  await auth();
  let healthy = false;
  try {
    healthy = await pingIrp();
  } catch {
    healthy = false;
  }
  return {
    label: 'IRP Status',
    value: healthy ? 'Online' : 'Unreachable',
    format: 'text',
    hint: healthy
      ? 'NIC IRP is reachable'
      : 'NIC IRP ping failed — check credentials or sandbox toggle',
    asOf: new Date().toISOString(),
  };
}

export async function getAgeingReceivables(): Promise<DashboardTile> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ count: sql<string>`count(*)` })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'tax_invoice'),
        eq(appSalesDoc.status, 'submitted'),
        lt(appSalesDoc.docDate, cutoff),
      ),
    );
  return {
    label: 'Ageing Receivables',
    value: Number.parseInt(rows[0]?.count ?? '0', 10),
    format: 'number',
    hint: 'Tax invoices unpaid >30 days',
    asOf: new Date().toISOString(),
  };
}

export async function getAgeingPayables(): Promise<DashboardTile> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const now = new Date();
  const rows = await db
    .select({
      outstanding: sql<string>`coalesce(sum(${appVendorBill.total} - ${appVendorBill.paidAmount}), 0)`,
    })
    .from(appVendorBill)
    .where(
      and(
        eq(appVendorBill.orgId, orgId),
        notInArray(appVendorBill.status, ['paid', 'cancelled']),
        lt(appVendorBill.dueDate, now),
      ),
    );
  return {
    label: 'Ageing Payables',
    value: Number.parseFloat(rows[0]?.outstanding ?? '0'),
    format: 'inr',
    hint: 'Vendor bills past due date',
    asOf: new Date().toISOString(),
  };
}

export interface AgeingBucket {
  label: string;
  count: number;
  amount: number;
}

export interface AgeingData {
  buckets: AgeingBucket[];
  totalCount: number;
  totalAmount: number;
  asOf: string;
}

export async function getAgeingReceivablesBuckets(): Promise<AgeingData> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const now = new Date();

  const rows = await db
    .select({
      docDate: appSalesDoc.docDate,
      total: appSalesDoc.total,
    })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, 'tax_invoice'),
        eq(appSalesDoc.status, 'submitted'),
      ),
    );

  const buckets = [
    { label: '0–30 days', count: 0, amount: 0, min: 0, max: 30 },
    { label: '31–60 days', count: 0, amount: 0, min: 31, max: 60 },
    { label: '61–90 days', count: 0, amount: 0, min: 61, max: 90 },
    { label: '90+ days', count: 0, amount: 0, min: 91, max: Number.POSITIVE_INFINITY },
  ];

  for (const row of rows) {
    const ageDays = Math.floor((now.getTime() - new Date(row.docDate).getTime()) / 86_400_000);
    const bucket = buckets.find((b) => ageDays >= b.min && ageDays <= b.max);
    if (bucket) {
      bucket.count += 1;
      bucket.amount += Number.parseFloat(row.total ?? '0');
    }
  }

  const totalCount = buckets.reduce((s, b) => s + b.count, 0);
  const totalAmount = buckets.reduce((s, b) => s + b.amount, 0);

  return {
    buckets: buckets.map(({ label, count, amount }) => ({ label, count, amount })),
    totalCount,
    totalAmount,
    asOf: now.toISOString(),
  };
}

export async function getAgeingPayablesBuckets(): Promise<AgeingData> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const now = new Date();

  const rows = await db
    .select({
      dueDate: appVendorBill.dueDate,
      total: appVendorBill.total,
      paidAmount: appVendorBill.paidAmount,
    })
    .from(appVendorBill)
    .where(
      and(eq(appVendorBill.orgId, orgId), notInArray(appVendorBill.status, ['paid', 'cancelled'])),
    );

  const buckets = [
    { label: 'Not yet due', count: 0, amount: 0, min: Number.NEGATIVE_INFINITY, max: 0 },
    { label: '1–30 days overdue', count: 0, amount: 0, min: 1, max: 30 },
    { label: '31–60 days', count: 0, amount: 0, min: 31, max: 60 },
    { label: '60+ days', count: 0, amount: 0, min: 61, max: Number.POSITIVE_INFINITY },
  ];

  for (const row of rows) {
    const overduedays = Math.floor((now.getTime() - new Date(row.dueDate).getTime()) / 86_400_000);
    const outstanding =
      Number.parseFloat(row.total ?? '0') - Number.parseFloat(row.paidAmount ?? '0');
    const bucket = buckets.find((b) => overduedays >= b.min && overduedays <= b.max);
    if (bucket) {
      bucket.count += 1;
      bucket.amount += outstanding;
    }
  }

  const totalCount = buckets.reduce((s, b) => s + b.count, 0);
  const totalAmount = buckets.reduce((s, b) => s + b.amount, 0);

  return {
    buckets: buckets.map(({ label, count, amount }) => ({ label, count, amount })),
    totalCount,
    totalAmount,
    asOf: now.toISOString(),
  };
}

export async function getPendingApprovalsCount(): Promise<DashboardTile> {
  await auth();
  const rows = await db
    .select({ count: sql<string>`count(*)` })
    .from(appApproval)
    .where(eq(appApproval.decision, 'pending'));
  return {
    label: 'Pending Approvals',
    value: Number.parseInt(rows[0]?.count ?? '0', 10),
    format: 'number',
    hint: 'Purchase orders awaiting CEO approval',
    asOf: new Date().toISOString(),
  };
}
