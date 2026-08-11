import 'server-only';

import { auth } from '@/lib/auth';
import { getFinancialReport } from '@/server/queries/finance';
import { getFixedAssets } from '@/server/queries/fixed-assets';

/**
 * Derived Trial Balance — the accounting backbone view, ASSEMBLED from the live
 * descriptive figures (P&L flows + balance-sheet balances + fixed-asset net
 * block & depreciation) rather than a posted double-entry ledger. Equity is the
 * balancing figure, so total debits = total credits by construction.
 *
 * Honest by design: clearly labelled as derived/indicative, not a statutory TB
 * from a general ledger. When a real GL lands, this view is replaced by actual
 * account balances.
 */

export type TbGroup = 'Assets' | 'Expenses' | 'Liabilities' | 'Income' | 'Equity';

export interface TbRow {
  account: string;
  group: TbGroup;
  debit: number;
  credit: number;
  note?: string;
}

export interface TrialBalance {
  fy: string;
  generatedAt: string;
  rows: TbRow[];
  totalDebit: number;
  totalCredit: number;
  /** ≈ 0 by construction (equity is the plug). */
  difference: number;
  balanced: boolean;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

export async function getTrialBalance(fy: string): Promise<TrialBalance> {
  await auth();
  const [report, assets] = await Promise.all([getFinancialReport(fy), getFixedAssets(fy)]);

  const cash = report.headline.cash;
  const ar = Math.max(report.workingCapital.arOutstanding, 0);
  const inventory = report.workingCapital.inventoryValue;
  const ap = report.workingCapital.apOutstanding;
  const gstNet = report.gst.net; // output − input
  const revenue = report.headline.revenue;
  const cogs = report.pnl.cogs;
  const operatingExpenses = report.pnl.vendorBills;
  const employeeExpenses = report.pnl.employeeExpenses;
  const fixedNet = assets.summary.netBlock;
  const depreciation = assets.summary.fyDepreciation;

  const rows: TbRow[] = [];
  const dr = (account: string, group: TbGroup, amount: number, note?: string) => {
    if (Math.abs(amount) > 0.005) rows.push({ account, group, debit: r2(amount), credit: 0, note });
  };
  const cr = (account: string, group: TbGroup, amount: number, note?: string) => {
    if (Math.abs(amount) > 0.005) rows.push({ account, group, debit: 0, credit: r2(amount), note });
  };

  // Assets (debit balances)
  dr('Cash & bank', 'Assets', cash, report.cashFlow.cashSource);
  dr('Accounts receivable', 'Assets', ar);
  dr('Inventory', 'Assets', inventory);
  dr('Fixed assets (net block)', 'Assets', fixedNet, 'After accumulated depreciation');
  if (gstNet < 0) dr('GST input credit (ITC) recoverable', 'Assets', -gstNet);

  // Expenses (debit) — FYTD
  dr('Cost of goods sold', 'Expenses', cogs);
  dr('Operating expenses (vendor bills)', 'Expenses', operatingExpenses);
  dr('Employee & reimbursable expenses', 'Expenses', employeeExpenses);
  dr('Depreciation', 'Expenses', depreciation, 'Schedule II, this FY');

  // Liabilities (credit)
  cr('Accounts payable', 'Liabilities', ap);
  if (gstNet > 0) cr('GST payable', 'Liabilities', gstNet);

  // Income (credit) — FYTD
  cr('Revenue (ex-GST)', 'Income', revenue);

  // Equity is the balancing plug (opening equity + prior retained earnings).
  const debitSoFar = rows.reduce((s, r) => s + r.debit, 0);
  const creditSoFar = rows.reduce((s, r) => s + r.credit, 0);
  const equityPlug = r2(debitSoFar - creditSoFar);
  if (equityPlug >= 0) {
    cr('Equity & reserves (derived)', 'Equity', equityPlug, 'Balancing figure');
  } else {
    dr('Accumulated deficit (derived)', 'Equity', -equityPlug, 'Balancing figure');
  }

  const totalDebit = r2(rows.reduce((s, r) => s + r.debit, 0));
  const totalCredit = r2(rows.reduce((s, r) => s + r.credit, 0));
  const difference = r2(totalDebit - totalCredit);

  return {
    fy,
    generatedAt: report.generatedAt,
    rows,
    totalDebit,
    totalCredit,
    difference,
    balanced: Math.abs(difference) < 0.5,
  };
}
