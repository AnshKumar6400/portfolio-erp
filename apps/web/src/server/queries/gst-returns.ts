import 'server-only';

import { appExpense, appSalesDoc, appVendorBill } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { fyDateRange, fyMonths } from '@/lib/fy';
import { and, eq, gte, lte, notInArray, sql } from 'drizzle-orm';

/**
 * GST returns & compliance — an indicative GSTR-1 (outward) + GSTR-3B (net
 * liability) view assembled from the live tax invoices, vendor bills and the
 * GST captured on expenses (input credit). India-specific.
 *
 * Honest conventions:
 *  - Output tax = CGST+SGST+IGST on **submitted tax invoices** (GSTR-1 outward).
 *  - Input tax credit (ITC) = GST on vendor bills (not cancelled) **plus** the
 *    GST on expenses explicitly flagged ITC-eligible (a proper tax invoice that
 *    is not a Section 17(5) blocked credit). Hand bills / blocked credits are
 *    shown separately as "ITC not claimable".
 *  - Net GST payable (3B, cash) = output tax − eligible ITC, floored at ₹0
 *    (excess ITC carries forward; it is never a cash refund here).
 *  - GSTR-2B match flag on bills splits ITC into matched vs to-reconcile.
 *
 * This is a management view to gauge filing readiness, not a filed return.
 */

const TAX_INVOICE = { type: 'tax_invoice', status: 'submitted' } as const;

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

export interface GstMonthRow {
  key: string;
  label: string;
  taxableSales: number;
  outputTax: number;
  taxablePurchases: number;
  itc: number;
  net: number;
}

export interface GstTaxSplit {
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface GstReturns {
  fy: string;
  generatedAt: string;
  /** Outward supplies — GSTR-1 side. */
  output: GstTaxSplit & { taxableValue: number; invoiceCount: number };
  /** Input credit from vendor bills + ITC-eligible expenses. */
  itc: {
    bills: GstTaxSplit & { taxableValue: number };
    expenses: number;
    matched: number;
    unmatched: number;
    eligibleTotal: number;
  };
  /** GST on expenses captured but NOT claimable (hand bills, blocked credits). */
  blockedCredit: number;
  /** GSTR-3B net cash liability = max(0, output − eligible ITC). */
  netPayable: number;
  /** ITC carried forward when credits exceed output tax. */
  itcCarryForward: number;
  months: GstMonthRow[];
}

const EMPTY_SPLIT: GstTaxSplit = { cgst: 0, sgst: 0, igst: 0, total: 0 };

export async function getGstReturns(fy: string): Promise<GstReturns> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const { start, end } = fyDateRange(fy);

  // ── Output tax (GSTR-1 outward) — submitted tax invoices, by month ──────────
  const outputP = db
    .select({
      m: sql<string>`to_char(${appSalesDoc.docDate}, 'YYYY-MM')`,
      taxable: sql<string>`coalesce(sum(${appSalesDoc.subtotal}), 0)`,
      cgst: sql<string>`coalesce(sum(${appSalesDoc.cgst}), 0)`,
      sgst: sql<string>`coalesce(sum(${appSalesDoc.sgst}), 0)`,
      igst: sql<string>`coalesce(sum(${appSalesDoc.igst}), 0)`,
      count: sql<string>`count(*)`,
    })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        eq(appSalesDoc.type, TAX_INVOICE.type),
        eq(appSalesDoc.status, TAX_INVOICE.status),
        gte(appSalesDoc.docDate, start),
        lte(appSalesDoc.docDate, end),
      ),
    )
    .groupBy(sql`to_char(${appSalesDoc.docDate}, 'YYYY-MM')`);

  // ── Input tax credit from vendor bills, by month + 2B match split ───────────
  const billsP = db
    .select({
      m: sql<string>`to_char(${appVendorBill.billDate}, 'YYYY-MM')`,
      taxable: sql<string>`coalesce(sum(${appVendorBill.subtotal}), 0)`,
      cgst: sql<string>`coalesce(sum(${appVendorBill.cgst}), 0)`,
      sgst: sql<string>`coalesce(sum(${appVendorBill.sgst}), 0)`,
      igst: sql<string>`coalesce(sum(${appVendorBill.igst}), 0)`,
      matched: sql<string>`coalesce(sum((${appVendorBill.cgst} + ${appVendorBill.sgst} + ${appVendorBill.igst}) * (case when ${appVendorBill.gstr2bMatched} then 1 else 0 end)), 0)`,
    })
    .from(appVendorBill)
    .where(
      and(
        eq(appVendorBill.orgId, orgId),
        notInArray(appVendorBill.status, ['cancelled']),
        gte(appVendorBill.billDate, start),
        lte(appVendorBill.billDate, end),
      ),
    )
    .groupBy(sql`to_char(${appVendorBill.billDate}, 'YYYY-MM')`);

  // ── ITC captured on expenses (eligible vs blocked), by month ────────────────
  // Wrapped in safe() — degrades if migration 0027 (GST columns) isn't applied.
  const expenseDate = sql`coalesce(${appExpense.expenseDate}, ${appExpense.createdAt})`;
  const expensesP = safe(
    db
      .select({
        m: sql<string>`to_char(${expenseDate}, 'YYYY-MM')`,
        eligible: sql<string>`coalesce(sum(${appExpense.gstAmount} * (case when ${appExpense.itcEligible} then 1 else 0 end)), 0)`,
        blocked: sql<string>`coalesce(sum(${appExpense.gstAmount} * (case when ${appExpense.itcEligible} then 0 else 1 end)), 0)`,
      })
      .from(appExpense)
      .where(
        and(
          eq(appExpense.orgId, orgId),
          notInArray(appExpense.status, ['rejected']),
          gte(expenseDate, start),
          lte(expenseDate, end),
        ),
      )
      .groupBy(sql`to_char(${expenseDate}, 'YYYY-MM')`),
    [],
  );

  const [outputRows, billRows, expenseRows] = await Promise.all([
    safe(outputP, []),
    safe(billsP, []),
    expensesP,
  ]);

  // ── Index by month key ──────────────────────────────────────────────────────
  const outByMonth = new Map<string, { taxable: number; tax: number }>();
  const output = { ...EMPTY_SPLIT, taxableValue: 0, invoiceCount: 0 };
  for (const row of outputRows) {
    const tax = num(row.cgst) + num(row.sgst) + num(row.igst);
    output.cgst += num(row.cgst);
    output.sgst += num(row.sgst);
    output.igst += num(row.igst);
    output.taxableValue += num(row.taxable);
    output.invoiceCount += Math.round(num(row.count));
    outByMonth.set(row.m, { taxable: num(row.taxable), tax });
  }
  output.total = output.cgst + output.sgst + output.igst;

  const itcByMonth = new Map<string, { taxable: number; tax: number }>();
  const bills = { ...EMPTY_SPLIT, taxableValue: 0 };
  let matched = 0;
  for (const row of billRows) {
    const tax = num(row.cgst) + num(row.sgst) + num(row.igst);
    bills.cgst += num(row.cgst);
    bills.sgst += num(row.sgst);
    bills.igst += num(row.igst);
    bills.taxableValue += num(row.taxable);
    matched += num(row.matched);
    itcByMonth.set(row.m, { taxable: num(row.taxable), tax });
  }
  bills.total = bills.cgst + bills.sgst + bills.igst;

  const expItcByMonth = new Map<string, number>();
  let expenseItc = 0;
  let blockedCredit = 0;
  for (const row of expenseRows) {
    expenseItc += num(row.eligible);
    blockedCredit += num(row.blocked);
    expItcByMonth.set(row.m, num(row.eligible));
  }

  const eligibleTotal = bills.total + expenseItc;
  const netPayable = Math.max(0, output.total - eligibleTotal);
  const itcCarryForward = Math.max(0, eligibleTotal - output.total);

  // ── Monthly statement (Apr → Mar) ───────────────────────────────────────────
  const months: GstMonthRow[] = fyMonths(fy).map(({ key, label }) => {
    const out = outByMonth.get(key);
    const billItc = itcByMonth.get(key);
    const expItc = expItcByMonth.get(key) ?? 0;
    const outputTax = out?.tax ?? 0;
    const itc = (billItc?.tax ?? 0) + expItc;
    return {
      key,
      label,
      taxableSales: r2(out?.taxable ?? 0),
      outputTax: r2(outputTax),
      taxablePurchases: r2(billItc?.taxable ?? 0),
      itc: r2(itc),
      net: r2(Math.max(0, outputTax - itc)),
    };
  });

  return {
    fy,
    generatedAt: new Date().toISOString(),
    output: {
      cgst: r2(output.cgst),
      sgst: r2(output.sgst),
      igst: r2(output.igst),
      total: r2(output.total),
      taxableValue: r2(output.taxableValue),
      invoiceCount: output.invoiceCount,
    },
    itc: {
      bills: {
        cgst: r2(bills.cgst),
        sgst: r2(bills.sgst),
        igst: r2(bills.igst),
        total: r2(bills.total),
        taxableValue: r2(bills.taxableValue),
      },
      expenses: r2(expenseItc),
      matched: r2(matched),
      unmatched: r2(Math.max(0, bills.total - matched)),
      eligibleTotal: r2(eligibleTotal),
    },
    blockedCredit: r2(blockedCredit),
    netPayable: r2(netPayable),
    itcCarryForward: r2(itcCarryForward),
    months,
  };
}
