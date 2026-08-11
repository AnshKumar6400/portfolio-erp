import 'server-only';

import {
  appCustomerPayment,
  appExpense,
  appFixedAsset,
  appOpeningBalance,
  appPayment,
} from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { fyDateRange, fyMonths } from '@/lib/fy';
import { getFinancialReport } from '@/server/queries/finance';
import { and, eq, gte, lt, lte, notInArray, sql } from 'drizzle-orm';

/**
 * Cash-flow statement (direct method, FYTD) — reconciles opening cash to the
 * current cash position through the operating receipts/payments we measure
 * precisely, with a single balancing line for everything else (investing,
 * financing, taxes), annotated by capex/disposals from the asset register.
 *
 * Honest conventions:
 *  - Operating section uses actual cash movements: customer receipts, supplier
 *    (vendor-bill) payments, and expense/payroll outflows — the same figures as
 *    the finance report's cash flow.
 *  - Opening cash is reconstructed = opening cash/bank balances + pre-FY
 *    receipts − pre-FY supplier payments − pre-FY expenses. It is an estimate
 *    when no statutory opening balance is on file.
 *  - The "other movements" line is the plug = closing − opening − operating, so
 *    the statement always ties. In the derived-cash world it is ≈0; against a
 *    real bank closing it captures capex, GST remittances and financing.
 */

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

export interface CashFlowMonth {
  key: string;
  label: string;
  receipts: number;
  payments: number;
  net: number;
}

export interface CashFlowStatement {
  fy: string;
  generatedAt: string;
  cashSource: 'bank' | 'derived' | 'none';
  openingCash: number;
  closingCash: number;
  netChange: number;
  operating: {
    customerReceipts: number;
    supplierPayments: number;
    expensePayments: number;
    net: number;
  };
  /** Balancing line: investing + financing + taxes + any unexplained movement. */
  otherMovements: number;
  /** Memo from the fixed-asset register (already inside otherMovements). */
  memo: { capex: number; disposalProceeds: number };
  months: CashFlowMonth[];
}

export async function getCashFlowStatement(fy: string): Promise<CashFlowStatement> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const { start, end } = fyDateRange(fy);
  // The asset register uses `date` columns — compare with YYYY-MM-DD strings.
  const fmtDate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const startDate = fmtDate(start);
  const endDate = fmtDate(end);

  const receiptMonth = sql<string>`to_char(${appCustomerPayment.paymentDate}, 'YYYY-MM')`;
  const vendorMonth = sql<string>`to_char(${appPayment.paymentDate}, 'YYYY-MM')`;
  const expenseMonth = sql<string>`to_char(${appExpense.createdAt}, 'YYYY-MM')`;

  const [
    report,
    openingBalRow,
    receiptsBeforeRow,
    vendorBeforeRow,
    expenseBeforeRow,
    monthlyReceipts,
    monthlyVendor,
    monthlyExpense,
    capexRow,
    disposalRow,
  ] = await Promise.all([
    getFinancialReport(fy),
    db
      .select({ v: sql<string>`coalesce(sum(${appOpeningBalance.amount}), 0)` })
      .from(appOpeningBalance)
      .where(
        and(
          eq(appOpeningBalance.orgId, orgId),
          eq(appOpeningBalance.drCr, 'DR'),
          sql`(lower(${appOpeningBalance.accountName}) like '%cash%' or lower(${appOpeningBalance.accountName}) like '%bank%')`,
        ),
      ),
    db
      .select({ v: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)` })
      .from(appCustomerPayment)
      .where(and(eq(appCustomerPayment.orgId, orgId), lt(appCustomerPayment.paymentDate, start))),
    db
      .select({ v: sql<string>`coalesce(sum(${appPayment.netAmount}), 0)` })
      .from(appPayment)
      .where(and(eq(appPayment.orgId, orgId), lt(appPayment.paymentDate, start))),
    db
      .select({ v: sql<string>`coalesce(sum(${appExpense.amount}), 0)` })
      .from(appExpense)
      .where(
        and(
          eq(appExpense.orgId, orgId),
          notInArray(appExpense.status, ['rejected']),
          lt(appExpense.createdAt, start),
        ),
      ),
    db
      .select({
        m: receiptMonth,
        v: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)`,
      })
      .from(appCustomerPayment)
      .where(
        and(
          eq(appCustomerPayment.orgId, orgId),
          gte(appCustomerPayment.paymentDate, start),
          lte(appCustomerPayment.paymentDate, end),
        ),
      )
      .groupBy(receiptMonth),
    db
      .select({
        m: vendorMonth,
        v: sql<string>`coalesce(sum(${appPayment.netAmount}), 0)`,
      })
      .from(appPayment)
      .where(
        and(
          eq(appPayment.orgId, orgId),
          gte(appPayment.paymentDate, start),
          lte(appPayment.paymentDate, end),
        ),
      )
      .groupBy(vendorMonth),
    db
      .select({
        m: expenseMonth,
        v: sql<string>`coalesce(sum(${appExpense.amount}), 0)`,
      })
      .from(appExpense)
      .where(
        and(
          eq(appExpense.orgId, orgId),
          notInArray(appExpense.status, ['rejected']),
          gte(appExpense.createdAt, start),
          lte(appExpense.createdAt, end),
        ),
      )
      .groupBy(expenseMonth),
    safe(
      db
        .select({ v: sql<string>`coalesce(sum(${appFixedAsset.cost}), 0)` })
        .from(appFixedAsset)
        .where(
          and(
            eq(appFixedAsset.orgId, orgId),
            gte(appFixedAsset.acquisitionDate, startDate),
            lte(appFixedAsset.acquisitionDate, endDate),
          ),
        ),
      [],
    ),
    safe(
      db
        .select({ v: sql<string>`coalesce(sum(${appFixedAsset.disposalValue}), 0)` })
        .from(appFixedAsset)
        .where(
          and(
            eq(appFixedAsset.orgId, orgId),
            eq(appFixedAsset.disposed, true),
            gte(appFixedAsset.disposalDate, startDate),
            lte(appFixedAsset.disposalDate, endDate),
          ),
        ),
      [],
    ),
  ]);

  const customerReceipts = report.cashFlow.customerReceipts;
  const supplierPayments = report.cashFlow.vendorPayments;
  const expensePayments = report.cashFlow.expensePayments;
  const operatingNet = customerReceipts - supplierPayments - expensePayments;

  const closingCash = report.cashFlow.cashPosition;
  const openingCash = r2(
    num(openingBalRow[0]?.v) +
      num(receiptsBeforeRow[0]?.v) -
      num(vendorBeforeRow[0]?.v) -
      num(expenseBeforeRow[0]?.v),
  );
  const netChange = r2(closingCash - openingCash);
  const otherMovements = r2(netChange - operatingNet);

  const receiptsByMonth = new Map(monthlyReceipts.map((r) => [r.m, num(r.v)]));
  const vendorByMonth = new Map(monthlyVendor.map((r) => [r.m, num(r.v)]));
  const expenseByMonth = new Map(monthlyExpense.map((r) => [r.m, num(r.v)]));

  const months: CashFlowMonth[] = fyMonths(fy).map(({ key, label }) => {
    const receipts = receiptsByMonth.get(key) ?? 0;
    const payments = (vendorByMonth.get(key) ?? 0) + (expenseByMonth.get(key) ?? 0);
    return {
      key,
      label,
      receipts: r2(receipts),
      payments: r2(payments),
      net: r2(receipts - payments),
    };
  });

  return {
    fy,
    generatedAt: report.generatedAt,
    cashSource: report.cashFlow.cashSource,
    openingCash,
    closingCash: r2(closingCash),
    netChange,
    operating: {
      customerReceipts: r2(customerReceipts),
      supplierPayments: r2(supplierPayments),
      expensePayments: r2(expensePayments),
      net: r2(operatingNet),
    },
    otherMovements,
    memo: { capex: r2(num(capexRow[0]?.v)), disposalProceeds: r2(num(disposalRow[0]?.v)) },
    months,
  };
}
