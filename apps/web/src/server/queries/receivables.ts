import 'server-only';

import { appCustomerPayment, appOrganization, appSalesDoc } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, eq, gte, sql } from 'drizzle-orm';

/**
 * Accounts-receivable collections & DSO — a per-customer, per-invoice ageing
 * drill-down assembled from submitted tax invoices and customer payments.
 *
 * Honest conventions (consistent with the finance report):
 *  - Receivables use the GST-inclusive invoice `total` (what the customer owes),
 *    net of payments received.
 *  - Payments tagged to an invoice (`salesDocId`) settle that invoice first;
 *    any surplus and all untagged payments are applied FIFO to the customer's
 *    oldest open invoices.
 *  - Sales documents carry no explicit due date / net terms, so age is measured
 *    from the invoice date and "overdue" means aged beyond 30 days (matching the
 *    finance report's ageing convention). Adjust once payment terms are stored.
 */

const TAX_INVOICE = { type: 'tax_invoice', status: 'submitted' } as const;
const DAY_MS = 86_400_000;

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;
const r2 = (n: number): number => Math.round(n * 100) / 100;

export type ArBucketKey = 'current' | 'd30' | 'd60' | 'd90' | 'd90plus';

const BUCKET_LABELS: Record<ArBucketKey, string> = {
  current: '0–30 days',
  d30: '31–60 days',
  d60: '61–90 days',
  d90: '91–120 days',
  d90plus: '120+ days',
};

function bucketOf(ageDays: number): ArBucketKey {
  if (ageDays <= 30) return 'current';
  if (ageDays <= 60) return 'd30';
  if (ageDays <= 90) return 'd60';
  if (ageDays <= 120) return 'd90';
  return 'd90plus';
}

export interface ReceivableInvoice {
  id: string;
  docNumber: string;
  customerId: string;
  customerName: string;
  docDate: string;
  total: number;
  paid: number;
  outstanding: number;
  ageDays: number;
  bucket: ArBucketKey;
}

export interface ReceivableCustomer {
  id: string;
  name: string;
  outstanding: number;
  current: number;
  overdue: number;
  oldestDays: number;
  invoiceCount: number;
  buckets: Record<ArBucketKey, number>;
}

export interface ReceivablesReport {
  generatedAt: string;
  totalOutstanding: number;
  overdueValue: number;
  overdueCount: number;
  dso: number;
  weightedAvgDays: number;
  buckets: Array<{ key: ArBucketKey; label: string; amount: number; count: number }>;
  customers: ReceivableCustomer[];
  invoices: ReceivableInvoice[];
}

const ZERO_BUCKETS = (): Record<ArBucketKey, number> => ({
  current: 0,
  d30: 0,
  d60: 0,
  d90: 0,
  d90plus: 0,
});

export async function getReceivables(): Promise<ReceivablesReport> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const now = new Date();
  const trail365 = new Date(now.getTime() - 365 * DAY_MS);

  const invWhere = and(
    eq(appSalesDoc.orgId, orgId),
    eq(appSalesDoc.type, TAX_INVOICE.type),
    eq(appSalesDoc.status, TAX_INVOICE.status),
  );

  const [invoiceRows, paymentRows, revenue365Row] = await Promise.all([
    db
      .select({
        id: appSalesDoc.id,
        docNumber: appSalesDoc.docNumber,
        customerId: appSalesDoc.organizationId,
        docDate: appSalesDoc.docDate,
        total: appSalesDoc.total,
        legalName: appOrganization.legalName,
        tradeName: appOrganization.tradeName,
      })
      .from(appSalesDoc)
      .innerJoin(appOrganization, eq(appSalesDoc.organizationId, appOrganization.id))
      .where(invWhere),
    db
      .select({
        customerId: appCustomerPayment.organizationId,
        salesDocId: appCustomerPayment.salesDocId,
        amount: appCustomerPayment.amount,
      })
      .from(appCustomerPayment)
      .where(eq(appCustomerPayment.orgId, orgId)),
    db
      .select({ v: sql<string>`coalesce(sum(${appSalesDoc.subtotal}), 0)` })
      .from(appSalesDoc)
      .where(and(invWhere, gte(appSalesDoc.docDate, trail365))),
  ]);

  // Build the open-invoice working set.
  type Working = {
    id: string;
    docNumber: string;
    customerId: string;
    customerName: string;
    docDate: Date;
    total: number;
    paid: number;
  };
  const invoices = new Map<string, Working>();
  for (const row of invoiceRows) {
    invoices.set(row.id, {
      id: row.id,
      docNumber: row.docNumber,
      customerId: row.customerId,
      customerName: row.tradeName || row.legalName,
      docDate: new Date(row.docDate),
      total: num(row.total),
      paid: 0,
    });
  }

  // Pass 1 — apply invoice-tagged payments to their invoice; surplus to a pool.
  const pool = new Map<string, number>(); // customerId -> unallocated rupees
  const addPool = (customerId: string, amount: number) =>
    pool.set(customerId, (pool.get(customerId) ?? 0) + amount);

  for (const p of paymentRows) {
    const amount = num(p.amount);
    if (amount <= 0) continue;
    const inv = p.salesDocId ? invoices.get(p.salesDocId) : undefined;
    if (inv) {
      const take = Math.min(amount, inv.total - inv.paid);
      inv.paid += Math.max(0, take);
      const leftover = amount - Math.max(0, take);
      if (leftover > 0) addPool(inv.customerId, leftover);
    } else {
      addPool(p.customerId, amount);
    }
  }

  // Pass 2 — apply each customer's pool FIFO to their oldest open invoices.
  const byCustomer = new Map<string, Working[]>();
  for (const inv of invoices.values()) {
    const list = byCustomer.get(inv.customerId);
    if (list) list.push(inv);
    else byCustomer.set(inv.customerId, [inv]);
  }
  for (const [customerId, list] of byCustomer) {
    let credit = pool.get(customerId) ?? 0;
    if (credit <= 0) continue;
    list.sort((a, b) => a.docDate.getTime() - b.docDate.getTime());
    for (const inv of list) {
      if (credit <= 0) break;
      const due = inv.total - inv.paid;
      if (due <= 0) continue;
      const take = Math.min(credit, due);
      inv.paid += take;
      credit -= take;
    }
  }

  // Materialise open invoices + per-customer rollups.
  const openInvoices: ReceivableInvoice[] = [];
  const customers = new Map<string, ReceivableCustomer>();
  let totalOutstanding = 0;
  let overdueValue = 0;
  let overdueCount = 0;
  let weightedDays = 0;
  const bucketTotals = ZERO_BUCKETS();
  const bucketCounts = ZERO_BUCKETS();

  for (const inv of invoices.values()) {
    const outstanding = r2(inv.total - inv.paid);
    if (outstanding <= 0.5) continue;
    const ageDays = Math.max(0, Math.floor((now.getTime() - inv.docDate.getTime()) / DAY_MS));
    const bucket = bucketOf(ageDays);

    openInvoices.push({
      id: inv.id,
      docNumber: inv.docNumber,
      customerId: inv.customerId,
      customerName: inv.customerName,
      docDate: inv.docDate.toISOString(),
      total: r2(inv.total),
      paid: r2(inv.paid),
      outstanding,
      ageDays,
      bucket,
    });

    totalOutstanding += outstanding;
    weightedDays += outstanding * ageDays;
    bucketTotals[bucket] += outstanding;
    bucketCounts[bucket] += 1;
    if (bucket !== 'current') {
      overdueValue += outstanding;
      overdueCount += 1;
    }

    let cust = customers.get(inv.customerId);
    if (!cust) {
      cust = {
        id: inv.customerId,
        name: inv.customerName,
        outstanding: 0,
        current: 0,
        overdue: 0,
        oldestDays: 0,
        invoiceCount: 0,
        buckets: ZERO_BUCKETS(),
      };
      customers.set(inv.customerId, cust);
    }
    cust.outstanding = r2(cust.outstanding + outstanding);
    cust.buckets[bucket] = r2(cust.buckets[bucket] + outstanding);
    cust.invoiceCount += 1;
    cust.oldestDays = Math.max(cust.oldestDays, ageDays);
    if (bucket === 'current') cust.current = r2(cust.current + outstanding);
    else cust.overdue = r2(cust.overdue + outstanding);
  }

  openInvoices.sort((a, b) => b.ageDays - a.ageDays);
  const customerList = [...customers.values()].sort((a, b) => b.outstanding - a.outstanding);

  const revenue365 = num(revenue365Row[0]?.v);
  const dso = revenue365 > 0 ? Math.round((Math.max(totalOutstanding, 0) / revenue365) * 365) : 0;
  const weightedAvgDays = totalOutstanding > 0 ? Math.round(weightedDays / totalOutstanding) : 0;

  const buckets = (Object.keys(BUCKET_LABELS) as ArBucketKey[]).map((k) => ({
    key: k,
    label: BUCKET_LABELS[k],
    amount: r2(bucketTotals[k]),
    count: bucketCounts[k],
  }));

  return {
    generatedAt: now.toISOString(),
    totalOutstanding: r2(totalOutstanding),
    overdueValue: r2(overdueValue),
    overdueCount,
    dso,
    weightedAvgDays,
    buckets,
    customers: customerList,
    invoices: openInvoices,
  };
}
