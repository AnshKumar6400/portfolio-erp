import 'server-only';

import {
  appBankStatement,
  appCustomerPayment,
  appExpense,
  appOpeningBalance,
  appPayment,
  appSalesDoc,
  appStockBin,
  appVendorBill,
} from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, desc, eq, notInArray, sql } from 'drizzle-orm';

/**
 * Point-in-time (as-of-today) **indicative** balance sheet, assembled from the
 * live app_* tables. The app is not yet full double-entry, so equity is derived
 * as the balancing residual: Net worth = Total assets − Total liabilities. By
 * construction Assets = Liabilities + Equity.
 *
 * Conventions are kept identical to the CEO financial report (finance.ts):
 *  - Cash & bank: latest bank-statement closing balances per account, else a
 *    derived figure (opening cash/bank + receipts − vendor payments − expenses).
 *  - Accounts receivable: GST-inclusive `total` of submitted tax invoices, net
 *    of all customer payments received.
 *  - Inventory value: sum of `app_stock_bin.stock_value` (safe()-guarded — the
 *    inventory tables may not exist before migration 0016).
 *  - Accounts payable: open vendor bills (`total` − `paid_amount`).
 *  - Net GST payable: output GST (on submitted tax invoices) − input GST/ITC
 *    (on vendor bills). When ITC exceeds output it is a recoverable asset, not a
 *    liability — labelled honestly either way.
 *
 * Every line carries a source note. No values are mocked.
 */

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;

/**
 * Run a query, degrading to a fallback if it throws — e.g. the inventory tables
 * (`app_stock_bin`) do not exist where migration 0016 has not been applied. A
 * missing inventory table must not take down the whole balance sheet.
 */
async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

export type CashSource = 'bank' | 'derived' | 'none';

export interface BalanceSheetLine {
  label: string;
  amount: number;
  note: string;
}

export interface BalanceSheet {
  generatedAt: string;
  cashSource: CashSource;
  /** True when net GST is a recoverable ITC credit (input > output) → shown as an asset. */
  gstIsAsset: boolean;

  assets: {
    lines: BalanceSheetLine[];
    total: number;
  };
  liabilities: {
    lines: BalanceSheetLine[];
    total: number;
  };
  equity: {
    netWorth: number;
    note: string;
  };
}

const TAX_INVOICE = { type: 'tax_invoice', status: 'submitted' } as const;

export async function getBalanceSheet(): Promise<BalanceSheet> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const now = new Date();

  const invWhere = and(
    eq(appSalesDoc.orgId, orgId),
    eq(appSalesDoc.type, TAX_INVOICE.type),
    eq(appSalesDoc.status, TAX_INVOICE.status),
  );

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

  // ── AR — receivable balance (all-time) ──────────────────────────────────────
  const invoicesTotalP = db
    .select({ v: sql<string>`coalesce(sum(${appSalesDoc.total}), 0)` })
    .from(appSalesDoc)
    .where(invWhere);
  const customerPaidAllP = db
    .select({ v: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)` })
    .from(appCustomerPayment)
    .where(eq(appCustomerPayment.orgId, orgId));

  // ── Inventory asset value ───────────────────────────────────────────────────
  const inventoryP = db
    .select({ v: sql<string>`coalesce(sum(${appStockBin.stockValue}), 0)` })
    .from(appStockBin)
    .where(eq(appStockBin.orgId, orgId));

  // ── AP — payable balance (open bills) ───────────────────────────────────────
  const apRowsP = db
    .select({
      total: appVendorBill.total,
      paidAmount: appVendorBill.paidAmount,
    })
    .from(appVendorBill)
    .where(
      and(eq(appVendorBill.orgId, orgId), notInArray(appVendorBill.status, ['paid', 'cancelled'])),
    );

  // ── GST — output (sales) vs input/ITC (purchases), all-time ─────────────────
  const outputGstP = db
    .select({
      v: sql<string>`coalesce(sum(${appSalesDoc.cgst} + ${appSalesDoc.sgst} + ${appSalesDoc.igst}), 0)`,
    })
    .from(appSalesDoc)
    .where(invWhere);
  const inputGstP = db
    .select({
      v: sql<string>`coalesce(sum(${appVendorBill.cgst} + ${appVendorBill.sgst} + ${appVendorBill.igst}), 0)`,
    })
    .from(appVendorBill)
    .where(and(eq(appVendorBill.orgId, orgId), notInArray(appVendorBill.status, ['cancelled'])));

  const [
    bankRows,
    receiptsAll,
    vendorPayAll,
    expenseAll,
    openingCash,
    invoicesTotal,
    customerPaidAll,
    inventory,
    apRows,
    outputGstRow,
    inputGstRow,
  ] = await Promise.all([
    bankRowsP,
    receiptsAllP,
    vendorPayAllP,
    expenseAllP,
    openingCashP,
    invoicesTotalP,
    customerPaidAllP,
    safe(inventoryP, [{ v: '0' }]),
    apRowsP,
    outputGstP,
    inputGstP,
  ]);

  // ── Cash & bank ─────────────────────────────────────────────────────────────
  let cash = 0;
  let cashSource: CashSource = 'none';
  if (bankRows.length > 0) {
    const latestPerAccount = new Map<string, number>();
    for (const r of bankRows) {
      if (!latestPerAccount.has(r.accountName))
        latestPerAccount.set(r.accountName, num(r.closingBalance));
    }
    cash = [...latestPerAccount.values()].reduce((s, v) => s + v, 0);
    cashSource = 'bank';
  } else {
    const derived =
      num(openingCash[0]?.v) +
      num(receiptsAll[0]?.v) -
      num(vendorPayAll[0]?.v) -
      num(expenseAll[0]?.v);
    if (num(openingCash[0]?.v) !== 0 || num(receiptsAll[0]?.v) !== 0) {
      cash = derived;
      cashSource = 'derived';
    }
  }
  const cashNote =
    cashSource === 'bank'
      ? 'Latest bank-statement closing balances, summed per account.'
      : cashSource === 'derived'
        ? 'Derived: opening cash/bank + receipts − vendor payments − expense payouts (no bank statement on file).'
        : 'No bank statement or opening balance on file — cash position unavailable.';

  // ── Accounts receivable ─────────────────────────────────────────────────────
  const ar = num(invoicesTotal[0]?.v) - num(customerPaidAll[0]?.v);

  // ── Inventory ───────────────────────────────────────────────────────────────
  const inventoryValue = num(inventory[0]?.v);

  // ── Accounts payable ────────────────────────────────────────────────────────
  const ap = apRows.reduce((s, r) => s + (num(r.total) - num(r.paidAmount)), 0);

  // ── Net GST — payable (liability) or recoverable ITC (asset) ────────────────
  const gstOutput = num(outputGstRow[0]?.v);
  const gstInput = num(inputGstRow[0]?.v);
  const netGst = gstOutput - gstInput;
  const gstIsAsset = netGst < 0;

  // ── Assets ──────────────────────────────────────────────────────────────────
  const assetLines: BalanceSheetLine[] = [
    { label: 'Cash & bank', amount: cash, note: cashNote },
    {
      label: 'Accounts receivable',
      amount: ar,
      note: 'Submitted tax invoices (GST-inclusive) net of customer payments received.',
    },
    {
      label: 'Inventory value',
      amount: inventoryValue,
      note: 'Sum of stock-bin valuations (app_stock_bin.stock_value). ₹0 until inventory is wired.',
    },
  ];
  if (gstIsAsset) {
    assetLines.push({
      label: 'GST input credit (ITC) recoverable',
      amount: -netGst,
      note: 'Input GST exceeds output GST — net ITC is recoverable from the tax authority.',
    });
  }
  const totalAssets = assetLines.reduce((s, l) => s + l.amount, 0);

  // ── Liabilities ─────────────────────────────────────────────────────────────
  const liabilityLines: BalanceSheetLine[] = [
    {
      label: 'Accounts payable',
      amount: ap,
      note: 'Open vendor bills (total − paid amount), excluding paid and cancelled.',
    },
  ];
  if (!gstIsAsset) {
    liabilityLines.push({
      label: 'Net GST payable',
      amount: netGst,
      note: 'Output GST (on submitted tax invoices) − input GST/ITC (on vendor bills). Indicative — reconcile against GSTR-1 / GSTR-2B before filing.',
    });
  }
  const totalLiabilities = liabilityLines.reduce((s, l) => s + l.amount, 0);

  // ── Equity — balancing residual ─────────────────────────────────────────────
  const netWorth = totalAssets - totalLiabilities;

  return {
    generatedAt: now.toISOString(),
    cashSource,
    gstIsAsset,
    assets: { lines: assetLines, total: totalAssets },
    liabilities: { lines: liabilityLines, total: totalLiabilities },
    equity: {
      netWorth,
      note: 'Derived as the balancing figure: Net worth = Total assets − Total liabilities (retained earnings + capital). The app is not yet full double-entry, so equity is computed, not booked. Assets equal Liabilities + Equity by construction.',
    },
  };
}
