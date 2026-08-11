import 'server-only';

import { appBudget } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { fyDateRange } from '@/lib/fy';
import { and, eq } from 'drizzle-orm';

/**
 * FP&A Phase 3 — Budget vs Actual variance.
 *   Variance      = Actual − Budget
 *   Variance%     = (Actual − Budget) / Budget
 *   Favorable     = Actual > Budget for income; Actual < Budget for cost
 *
 * Budgets are entered as a single ANNUAL figure per category (migration 0022).
 * Comparing a full-year budget against fiscal-year-to-date actuals would be
 * apples-to-oranges mid-year, so we pro-rate the annual budget by the elapsed
 * fraction of the FY ("budget to date") and measure variance against that. The
 * annual figure is still shown for context.
 *
 * Actuals are not re-queried here — they are the same P&L numbers the finance
 * report already computed, passed in so the two views never disagree.
 *
 * Resilient: the budget table (0022) may be unapplied — the read degrades to
 * "no budgets set" rather than crashing the page.
 */

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;

async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

/** The P&L lines a budget can be set against (and how variance reads). */
export type BudgetKind = 'income' | 'cost' | 'profit';

export interface BudgetCategory {
  key: string;
  label: string;
  kind: BudgetKind;
  /** Derived rows (operating profit) are computed, not entered. */
  editable: boolean;
}

export const BUDGET_CATEGORIES: BudgetCategory[] = [
  { key: 'revenue', label: 'Revenue', kind: 'income', editable: true },
  { key: 'cogs', label: 'COGS / materials', kind: 'cost', editable: true },
  { key: 'vendor_bills', label: 'Vendor bills', kind: 'cost', editable: true },
  { key: 'employee_expenses', label: 'Employee expenses', kind: 'cost', editable: true },
  { key: 'operating_profit', label: 'Operating profit', kind: 'profit', editable: false },
];

/** Live P&L actuals (FYTD) the variance is measured against. */
export interface BudgetActuals {
  revenue: number;
  cogs: number;
  vendorBills: number;
  employeeExpenses: number;
  operatingProfit: number;
}

export interface BudgetLine {
  key: string;
  label: string;
  kind: BudgetKind;
  editable: boolean;
  annualBudget: number;
  budgetToDate: number;
  actual: number;
  variance: number;
  variancePct: number;
  favorable: boolean;
  budgetSet: boolean;
}

export interface BudgetVsActual {
  fy: string;
  /** Fraction (0–1) of the fiscal year elapsed — drives "budget to date". */
  elapsedFraction: number;
  elapsedPct: number;
  budgetSet: boolean;
  lines: BudgetLine[];
  /** Editable annual amounts, keyed by category, for the entry UI. */
  budgets: Record<string, number>;
}

/** What fraction of the FY has elapsed (0 before it starts, 1 once it's over). */
function fyElapsedFraction(fy: string, now: Date): number {
  const { start, end } = fyDateRange(fy);
  const total = end.getTime() - start.getTime();
  if (total <= 0) return 1;
  const elapsed = (now.getTime() - start.getTime()) / total;
  return Math.min(1, Math.max(0, elapsed));
}

export async function getBudgetVsActual(
  fy: string,
  actuals: BudgetActuals,
): Promise<BudgetVsActual> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';

  const rows = await safe(
    db
      .select({ category: appBudget.category, amount: appBudget.amount })
      .from(appBudget)
      .where(and(eq(appBudget.orgId, orgId), eq(appBudget.fy, fy), eq(appBudget.period, 'annual'))),
    [],
  );

  const budgets: Record<string, number> = {};
  for (const r of rows) budgets[r.category] = num(r.amount);

  const elapsedFraction = fyElapsedFraction(fy, new Date());

  const actualByKey: Record<string, number> = {
    revenue: actuals.revenue,
    cogs: actuals.cogs,
    vendor_bills: actuals.vendorBills,
    employee_expenses: actuals.employeeExpenses,
    operating_profit: actuals.operatingProfit,
  };

  // Operating profit is derived from the cost/income budgets, not entered.
  const opProfitBudget =
    (budgets.revenue ?? 0) -
    ((budgets.cogs ?? 0) + (budgets.vendor_bills ?? 0) + (budgets.employee_expenses ?? 0));

  const lines: BudgetLine[] = BUDGET_CATEGORIES.map((c) => {
    const annualBudget = c.key === 'operating_profit' ? opProfitBudget : (budgets[c.key] ?? 0);
    const budgetToDate = annualBudget * elapsedFraction;
    const actual = actualByKey[c.key] ?? 0;
    const variance = actual - budgetToDate;
    const variancePct = budgetToDate === 0 ? 0 : Math.round((variance / budgetToDate) * 1000) / 10;
    const favorable = c.kind === 'cost' ? variance <= 0 : variance >= 0;
    return {
      key: c.key,
      label: c.label,
      kind: c.kind,
      editable: c.editable,
      annualBudget,
      budgetToDate,
      actual,
      variance,
      variancePct,
      favorable,
      budgetSet: c.key === 'operating_profit' ? rows.length > 0 : c.key in budgets,
    };
  });

  return {
    fy,
    elapsedFraction,
    elapsedPct: Math.round(elapsedFraction * 100),
    budgetSet: rows.length > 0,
    lines,
    budgets,
  };
}
