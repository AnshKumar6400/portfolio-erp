import 'server-only';

import {
  appBankStatement,
  appCustomerPayment,
  appExpense,
  appItem,
  appOpeningBalance,
  appOrganization,
  appPayment,
  appSalesDoc,
  appSalesDocLine,
  appStockBin,
  appStockMovement,
  appVendorBill,
} from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { fyDateRange, fyMonths } from '@/lib/fy';
import { and, desc, eq, gte, lte, notInArray, sql } from 'drizzle-orm';

/**
 * CEO financial reporting — accrual P&L, cash flow, working capital, GST and
 * revenue analytics for a fiscal year, aggregated from the live app_* tables.
 *
 * Accounting conventions (kept honest and consistent):
 *  - Revenue is recognised from **submitted tax invoices**, taken **ex-GST**
 *    (`subtotal`). GST is a pass-through liability, never revenue.
 *  - Receivables (AR) use the **GST-inclusive** `total` (what the customer
 *    actually owes) net of customer payments received.
 *  - COGS = inventory **consumed** into builds (`build_consume` movements); it
 *    is ₹0 until inventory consumption is wired, so gross profit ≈ revenue then.
 *  - Vendor bills and employee expenses are operating costs; GST on them is
 *    input credit (ITC), tracked separately under GST, not as cost.
 *  - Day-metrics (DSO/DPO/DIO) annualise on a trailing-365-day denominator.
 *
 * Every figure carries a source note in the UI so the CEO sees exactly what
 * feeds it. No values are mocked.
 */

const DAY_MS = 86_400_000;

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;

const pct = (part: number, whole: number): number =>
  whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10;

const days = (balance: number, annualFlow: number): number =>
  annualFlow <= 0 ? 0 : Math.round((balance / annualFlow) * 365);

/**
 * Run a query, degrading to a fallback if it throws — e.g. the inventory
 * tables (`app_stock_bin`, `app_stock_movement`) do not exist in an environment
 * where migration 0016 has not been applied yet. A missing inventory table must
 * not take down the whole financial report.
 */
async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

export interface AgeingBucket {
  label: string;
  count: number;
  amount: number;
}

export type CashSource = 'bank' | 'derived' | 'none';

export interface FinancialReport {
  fy: string;
  generatedAt: string;
  period: { start: string; end: string };

  headline: {
    cash: number;
    cashSource: CashSource;
    revenue: number;
    grossProfit: number;
    grossMarginPct: number;
    netProfit: number;
    netMarginPct: number;
    netCashFlow: number;
    /** null = cash-flow positive (no burn). */
    runwayMonths: number | null;
  };

  pnl: {
    revenue: number;
    cogs: number;
    grossProfit: number;
    grossMarginPct: number;
    vendorBills: number;
    employeeExpenses: number;
    operatingExpenses: number;
    operatingProfit: number;
    netMarginPct: number;
  };

  cashFlow: {
    customerReceipts: number;
    vendorPayments: number;
    expensePayments: number;
    net: number;
    cashPosition: number;
    cashSource: CashSource;
  };

  workingCapital: {
    arOutstanding: number;
    dso: number;
    arBuckets: AgeingBucket[];
    apOutstanding: number;
    dpo: number;
    apBuckets: AgeingBucket[];
    inventoryValue: number;
    dio: number;
    cashConversionCycle: number;
  };

  gst: { output: number; input: number; net: number };

  revenueAnalytics: {
    monthly: Array<{ label: string; total: number }>;
    topCustomers: Array<{ name: string; revenue: number }>;
    byBusinessUnit: Array<{ unit: string; revenue: number }>;
  };

  invoices: { count: number; overdueCount: number; overdueValue: number };
}

const TAX_INVOICE = { type: 'tax_invoice', status: 'submitted' } as const;

export async function getFinancialReport(fy: string): Promise<FinancialReport> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const { start, end } = fyDateRange(fy);
  const now = new Date();
  const trail365 = new Date(now.getTime() - 365 * DAY_MS);
  const trail90 = new Date(now.getTime() - 90 * DAY_MS);

  const invWhere = and(
    eq(appSalesDoc.orgId, orgId),
    eq(appSalesDoc.type, TAX_INVOICE.type),
    eq(appSalesDoc.status, TAX_INVOICE.status),
  );

  // ── Revenue + output GST (FYTD, ex-GST) ─────────────────────────────────────
  const revenueRowP = db
    .select({
      revenue: sql<string>`coalesce(sum(${appSalesDoc.subtotal}), 0)`,
      outputGst: sql<string>`coalesce(sum(${appSalesDoc.cgst} + ${appSalesDoc.sgst} + ${appSalesDoc.igst}), 0)`,
      count: sql<string>`count(*)`,
    })
    .from(appSalesDoc)
    .where(and(invWhere, gte(appSalesDoc.docDate, start), lte(appSalesDoc.docDate, end)));

  // ── COGS — inventory consumed into builds (FYTD) ────────────────────────────
  const cogsRowP = db
    .select({
      v: sql<string>`coalesce(sum(-${appStockMovement.qty} * coalesce(${appStockMovement.unitCost}, 0)), 0)`,
    })
    .from(appStockMovement)
    .where(
      and(
        eq(appStockMovement.orgId, orgId),
        eq(appStockMovement.kind, 'build_consume'),
        gte(appStockMovement.createdAt, start),
        lte(appStockMovement.createdAt, end),
      ),
    );

  // ── Vendor bills (FYTD, ex-GST) + input GST ─────────────────────────────────
  const billsRowP = db
    .select({
      exGst: sql<string>`coalesce(sum(${appVendorBill.subtotal}), 0)`,
      inputGst: sql<string>`coalesce(sum(${appVendorBill.cgst} + ${appVendorBill.sgst} + ${appVendorBill.igst}), 0)`,
    })
    .from(appVendorBill)
    .where(
      and(
        eq(appVendorBill.orgId, orgId),
        notInArray(appVendorBill.status, ['cancelled']),
        gte(appVendorBill.billDate, start),
        lte(appVendorBill.billDate, end),
      ),
    );

  // ── Employee / reimbursable expenses (FYTD) ─────────────────────────────────
  const expenseRowP = db
    .select({ v: sql<string>`coalesce(sum(${appExpense.amount}), 0)` })
    .from(appExpense)
    .where(
      and(
        eq(appExpense.orgId, orgId),
        notInArray(appExpense.status, ['rejected']),
        gte(appExpense.createdAt, start),
        lte(appExpense.createdAt, end),
      ),
    );

  // ── Cash flow (FYTD) ────────────────────────────────────────────────────────
  const receiptsP = db
    .select({ v: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)` })
    .from(appCustomerPayment)
    .where(
      and(
        eq(appCustomerPayment.orgId, orgId),
        gte(appCustomerPayment.paymentDate, start),
        lte(appCustomerPayment.paymentDate, end),
      ),
    );
  const vendorPayP = db
    .select({ v: sql<string>`coalesce(sum(${appPayment.netAmount}), 0)` })
    .from(appPayment)
    .where(
      and(
        eq(appPayment.orgId, orgId),
        gte(appPayment.paymentDate, start),
        lte(appPayment.paymentDate, end),
      ),
    );

  // ── Trailing-90-day net cash flow (for burn / runway) ───────────────────────
  const receipts90P = db
    .select({ v: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)` })
    .from(appCustomerPayment)
    .where(and(eq(appCustomerPayment.orgId, orgId), gte(appCustomerPayment.paymentDate, trail90)));
  const vendorPay90P = db
    .select({ v: sql<string>`coalesce(sum(${appPayment.netAmount}), 0)` })
    .from(appPayment)
    .where(and(eq(appPayment.orgId, orgId), gte(appPayment.paymentDate, trail90)));
  const expense90P = db
    .select({ v: sql<string>`coalesce(sum(${appExpense.amount}), 0)` })
    .from(appExpense)
    .where(
      and(
        eq(appExpense.orgId, orgId),
        notInArray(appExpense.status, ['rejected']),
        gte(appExpense.createdAt, trail90),
      ),
    );

  // ── AR — receivable balance (all-time) + invoice ageing rows ────────────────
  const invoicesTotalP = db
    .select({ v: sql<string>`coalesce(sum(${appSalesDoc.total}), 0)` })
    .from(appSalesDoc)
    .where(invWhere);
  const customerPaidAllP = db
    .select({ v: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)` })
    .from(appCustomerPayment)
    .where(eq(appCustomerPayment.orgId, orgId));
  const arRowsP = db
    .select({ docDate: appSalesDoc.docDate, total: appSalesDoc.total })
    .from(appSalesDoc)
    .where(invWhere);

  // ── AP — payable balance (open bills) + ageing rows ─────────────────────────
  const apRowsP = db
    .select({
      dueDate: appVendorBill.dueDate,
      total: appVendorBill.total,
      paidAmount: appVendorBill.paidAmount,
    })
    .from(appVendorBill)
    .where(
      and(eq(appVendorBill.orgId, orgId), notInArray(appVendorBill.status, ['paid', 'cancelled'])),
    );

  // ── Trailing-365 denominators for day-metrics ───────────────────────────────
  const revenue365P = db
    .select({ v: sql<string>`coalesce(sum(${appSalesDoc.subtotal}), 0)` })
    .from(appSalesDoc)
    .where(and(invWhere, gte(appSalesDoc.docDate, trail365)));
  const purchases365P = db
    .select({ v: sql<string>`coalesce(sum(${appVendorBill.subtotal}), 0)` })
    .from(appVendorBill)
    .where(
      and(
        eq(appVendorBill.orgId, orgId),
        notInArray(appVendorBill.status, ['cancelled']),
        gte(appVendorBill.billDate, trail365),
      ),
    );
  const cogs365P = db
    .select({
      v: sql<string>`coalesce(sum(-${appStockMovement.qty} * coalesce(${appStockMovement.unitCost}, 0)), 0)`,
    })
    .from(appStockMovement)
    .where(
      and(
        eq(appStockMovement.orgId, orgId),
        eq(appStockMovement.kind, 'build_consume'),
        gte(appStockMovement.createdAt, trail365),
      ),
    );

  // ── Inventory asset value ───────────────────────────────────────────────────
  const inventoryP = db
    .select({ v: sql<string>`coalesce(sum(${appStockBin.stockValue}), 0)` })
    .from(appStockBin)
    .where(eq(appStockBin.orgId, orgId));

  // ── Cash position — latest bank closing balances, else derived ──────────────
  const bankRowsP = db
    .select({
      accountName: appBankStatement.accountName,
      statementDate: appBankStatement.statementDate,
      closingBalance: appBankStatement.closingBalance,
    })
    .from(appBankStatement)
    .where(eq(appBankStatement.orgId, orgId))
    .orderBy(desc(appBankStatement.statementDate));
  const receiptsAllP = db
    .select({ v: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)` })
    .from(appCustomerPayment)
    .where(eq(appCustomerPayment.orgId, orgId));
  const vendorPayAllP = db
    .select({ v: sql<string>`coalesce(sum(${appPayment.netAmount}), 0)` })
    .from(appPayment)
    .where(eq(appPayment.orgId, orgId));
  const expenseAllP = db
    .select({ v: sql<string>`coalesce(sum(${appExpense.amount}), 0)` })
    .from(appExpense)
    .where(and(eq(appExpense.orgId, orgId), notInArray(appExpense.status, ['rejected'])));
  const openingCashP = db
    .select({ v: sql<string>`coalesce(sum(${appOpeningBalance.amount}), 0)` })
    .from(appOpeningBalance)
    .where(
      and(
        eq(appOpeningBalance.orgId, orgId),
        eq(appOpeningBalance.drCr, 'DR'),
        sql`(lower(${appOpeningBalance.accountName}) like '%cash%' or lower(${appOpeningBalance.accountName}) like '%bank%')`,
      ),
    );

  // ── Revenue analytics (FYTD) ────────────────────────────────────────────────
  const monthlyP = db
    .select({
      bucket: sql<string>`to_char(date_trunc('month', ${appSalesDoc.docDate}), 'YYYY-MM')`,
      total: sql<string>`coalesce(sum(${appSalesDoc.subtotal}), 0)`,
    })
    .from(appSalesDoc)
    .where(and(invWhere, gte(appSalesDoc.docDate, start), lte(appSalesDoc.docDate, end)))
    .groupBy(sql`date_trunc('month', ${appSalesDoc.docDate})`);
  const topCustomersP = db
    .select({
      name: appOrganization.legalName,
      revenue: sql<string>`coalesce(sum(${appSalesDoc.subtotal}), 0)`,
    })
    .from(appSalesDoc)
    .innerJoin(appOrganization, eq(appSalesDoc.organizationId, appOrganization.id))
    .where(and(invWhere, gte(appSalesDoc.docDate, start), lte(appSalesDoc.docDate, end)))
    .groupBy(appOrganization.legalName)
    .orderBy(desc(sql`coalesce(sum(${appSalesDoc.subtotal}), 0)`))
    .limit(6);
  const byBuP = db
    .select({
      unit: appItem.businessUnit,
      revenue: sql<string>`coalesce(sum(${appSalesDocLine.taxableValue}), 0)`,
    })
    .from(appSalesDocLine)
    .innerJoin(appSalesDoc, eq(appSalesDocLine.docId, appSalesDoc.id))
    .innerJoin(appItem, eq(appSalesDocLine.itemId, appItem.id))
    .where(and(invWhere, gte(appSalesDoc.docDate, start), lte(appSalesDoc.docDate, end)))
    .groupBy(appItem.businessUnit)
    .orderBy(desc(sql`coalesce(sum(${appSalesDocLine.taxableValue}), 0)`));

  const [
    revenueRow,
    cogsRow,
    billsRow,
    expenseRow,
    receipts,
    vendorPay,
    receipts90,
    vendorPay90,
    expense90,
    invoicesTotal,
    customerPaidAll,
    arRows,
    apRows,
    revenue365,
    purchases365,
    cogs365,
    inventory,
    bankRows,
    receiptsAll,
    vendorPayAll,
    expenseAll,
    openingCash,
    monthly,
    topCustomers,
    byBu,
  ] = await Promise.all([
    revenueRowP,
    safe(cogsRowP, [{ v: '0' }]),
    billsRowP,
    expenseRowP,
    receiptsP,
    vendorPayP,
    receipts90P,
    vendorPay90P,
    expense90P,
    invoicesTotalP,
    customerPaidAllP,
    arRowsP,
    apRowsP,
    revenue365P,
    purchases365P,
    safe(cogs365P, [{ v: '0' }]),
    safe(inventoryP, [{ v: '0' }]),
    bankRowsP,
    receiptsAllP,
    vendorPayAllP,
    expenseAllP,
    openingCashP,
    monthlyP,
    topCustomersP,
    byBuP,
  ]);

  // ── P&L ─────────────────────────────────────────────────────────────────────
  const revenue = num(revenueRow[0]?.revenue);
  const cogs = num(cogsRow[0]?.v);
  const grossProfit = revenue - cogs;
  const vendorBills = num(billsRow[0]?.exGst);
  const employeeExpenses = num(expenseRow[0]?.v);
  const operatingExpenses = vendorBills + employeeExpenses;
  const operatingProfit = grossProfit - operatingExpenses;

  // ── Cash flow ───────────────────────────────────────────────────────────────
  const customerReceipts = num(receipts[0]?.v);
  const vendorPayments = num(vendorPay[0]?.v);
  const expensePayments = employeeExpenses;
  const netCashFlow = customerReceipts - vendorPayments - expensePayments;

  // ── Cash position ───────────────────────────────────────────────────────────
  let cashPosition = 0;
  let cashSource: CashSource = 'none';
  if (bankRows.length > 0) {
    const latestPerAccount = new Map<string, number>();
    for (const r of bankRows) {
      if (!latestPerAccount.has(r.accountName))
        latestPerAccount.set(r.accountName, num(r.closingBalance));
    }
    cashPosition = [...latestPerAccount.values()].reduce((s, v) => s + v, 0);
    cashSource = 'bank';
  } else {
    const derived =
      num(openingCash[0]?.v) +
      num(receiptsAll[0]?.v) -
      num(vendorPayAll[0]?.v) -
      num(expenseAll[0]?.v);
    if (num(openingCash[0]?.v) !== 0 || num(receiptsAll[0]?.v) !== 0) {
      cashPosition = derived;
      cashSource = 'derived';
    }
  }

  // ── Burn / runway (trailing 90d → monthly) ──────────────────────────────────
  const net90 = num(receipts90[0]?.v) - num(vendorPay90[0]?.v) - num(expense90[0]?.v);
  const monthlyBurn = net90 < 0 ? -net90 / 3 : 0;
  const runwayMonths =
    monthlyBurn > 0 && cashPosition > 0 ? Math.round((cashPosition / monthlyBurn) * 10) / 10 : null;

  // ── Working capital ─────────────────────────────────────────────────────────
  const arOutstanding = num(invoicesTotal[0]?.v) - num(customerPaidAll[0]?.v);
  const apOutstanding = apRows.reduce((s, r) => s + (num(r.total) - num(r.paidAmount)), 0);
  const inventoryValue = num(inventory[0]?.v);
  const dso = days(Math.max(arOutstanding, 0), num(revenue365[0]?.v));
  const dpo = days(apOutstanding, num(purchases365[0]?.v));
  const dio = days(inventoryValue, num(cogs365[0]?.v));
  const cashConversionCycle = dso + dio - dpo;

  const arBuckets = bucketByAge(
    arRows.map((r) => ({ at: new Date(r.docDate), amount: num(r.total) })),
    now,
    [
      { label: '0–30 days', min: 0, max: 30 },
      { label: '31–60 days', min: 31, max: 60 },
      { label: '61–90 days', min: 61, max: 90 },
      { label: '90+ days', min: 91, max: Number.POSITIVE_INFINITY },
    ],
  );
  const apBuckets = bucketByAge(
    apRows.map((r) => ({ at: new Date(r.dueDate), amount: num(r.total) - num(r.paidAmount) })),
    now,
    [
      { label: 'Not yet due', min: Number.NEGATIVE_INFINITY, max: 0 },
      { label: '1–30 days', min: 1, max: 30 },
      { label: '31–60 days', min: 31, max: 60 },
      { label: '60+ days', min: 61, max: Number.POSITIVE_INFINITY },
    ],
  );

  // Overdue receivables = invoice exposure older than 30 days.
  const overdue = arBuckets.filter((b) => b.label !== '0–30 days');
  const overdueValue = overdue.reduce((s, b) => s + b.amount, 0);
  const overdueCount = overdue.reduce((s, b) => s + b.count, 0);

  // ── GST ─────────────────────────────────────────────────────────────────────
  const gstOutput = num(revenueRow[0]?.outputGst);
  const gstInput = num(billsRow[0]?.inputGst);

  // ── Revenue analytics ───────────────────────────────────────────────────────
  const byBucket = new Map(monthly.map((m) => [m.bucket, num(m.total)]));
  const monthlySeries = fyMonths(fy).map((m) => ({
    label: m.label,
    total: byBucket.get(m.key) ?? 0,
  }));

  const BU_LABEL: Record<string, string> = {
    DESIGN: 'PCB Design',
    EMS: 'EMS / Manufacturing',
    CONSULTING: 'IoT Consulting',
  };

  return {
    fy,
    generatedAt: now.toISOString(),
    period: { start: start.toISOString(), end: end.toISOString() },
    headline: {
      cash: cashPosition,
      cashSource,
      revenue,
      grossProfit,
      grossMarginPct: pct(grossProfit, revenue),
      netProfit: operatingProfit,
      netMarginPct: pct(operatingProfit, revenue),
      netCashFlow,
      runwayMonths,
    },
    pnl: {
      revenue,
      cogs,
      grossProfit,
      grossMarginPct: pct(grossProfit, revenue),
      vendorBills,
      employeeExpenses,
      operatingExpenses,
      operatingProfit,
      netMarginPct: pct(operatingProfit, revenue),
    },
    cashFlow: {
      customerReceipts,
      vendorPayments,
      expensePayments,
      net: netCashFlow,
      cashPosition,
      cashSource,
    },
    workingCapital: {
      arOutstanding,
      dso,
      arBuckets,
      apOutstanding,
      dpo,
      apBuckets,
      inventoryValue,
      dio,
      cashConversionCycle,
    },
    gst: { output: gstOutput, input: gstInput, net: gstOutput - gstInput },
    revenueAnalytics: {
      monthly: monthlySeries,
      topCustomers: topCustomers.map((c) => ({ name: c.name, revenue: num(c.revenue) })),
      byBusinessUnit: byBu.map((b) => ({
        unit: BU_LABEL[b.unit] ?? b.unit,
        revenue: num(b.revenue),
      })),
    },
    invoices: {
      count: Number.parseInt(revenueRow[0]?.count ?? '0', 10),
      overdueCount,
      overdueValue,
    },
  };
}

function bucketByAge(
  rows: Array<{ at: Date; amount: number }>,
  now: Date,
  defs: Array<{ label: string; min: number; max: number }>,
): AgeingBucket[] {
  const buckets = defs.map((d) => ({
    label: d.label,
    count: 0,
    amount: 0,
    min: d.min,
    max: d.max,
  }));
  for (const row of rows) {
    const age = Math.floor((now.getTime() - row.at.getTime()) / DAY_MS);
    const b = buckets.find((x) => age >= x.min && age <= x.max);
    if (b) {
      b.count += 1;
      b.amount += row.amount;
    }
  }
  return buckets.map(({ label, count, amount }) => ({ label, count, amount }));
}
