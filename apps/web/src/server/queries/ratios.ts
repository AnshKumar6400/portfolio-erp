import 'server-only';

import { users } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { getBalanceSheet } from '@/server/queries/balance-sheet';
import { getFinancialReport } from '@/server/queries/finance';
import { and, eq, ne, sql } from 'drizzle-orm';

/**
 * Financial ratios & KPI dashboard — turns the descriptive numbers (P&L,
 * balance sheet, working capital) into liquidity / profitability / efficiency /
 * leverage *insight*. Composes getFinancialReport + getBalanceSheet; adds no new
 * tables. Every ratio carries its formula and an honest basis note; values that
 * can't be computed (zero denominator) degrade to null → shown as "—".
 *
 * Resilient: a failure in headcount degrades to 0; the upstream queries are
 * already safe()-guarded.
 */

export type RatioTone = 'good' | 'ok' | 'warn' | 'neutral';
export type RatioUnit = '%' | 'x' | 'days' | '₹' | '';

export interface Ratio {
  key: string;
  label: string;
  value: number | null;
  unit: RatioUnit;
  formula: string;
  tone: RatioTone;
  hint?: string;
}

export interface RatioGroup {
  title: string;
  note: string;
  ratios: Ratio[];
}

export interface FinancialRatios {
  fy: string;
  generatedAt: string;
  groups: RatioGroup[];
}

const round = (n: number, dp = 2): number => {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
};
/** Safe division → null when the denominator is zero. */
const div = (a: number, b: number): number | null => (b === 0 ? null : a / b);

/** Pick a tone from threshold bands; higher is better unless `invert`. */
function band(value: number | null, good: number, ok: number, invert = false): RatioTone {
  if (value === null) return 'neutral';
  const v = value;
  if (invert) {
    if (v <= good) return 'good';
    if (v <= ok) return 'ok';
    return 'warn';
  }
  if (v >= good) return 'good';
  if (v >= ok) return 'ok';
  return 'warn';
}

export async function getFinancialRatios(fy: string): Promise<FinancialRatios> {
  await auth();

  const [report, bs, headcount] = await Promise.all([
    getFinancialReport(fy),
    getBalanceSheet(),
    db
      .select({ c: sql<string>`count(*)` })
      .from(users)
      .where(and(eq(users.isActive, true), ne(users.role, 'client'), ne(users.role, 'vendor')))
      .then((r) => Number.parseInt(r[0]?.c ?? '0', 10))
      .catch(() => 0),
  ]);

  const cash = report.headline.cash;
  const ar = report.workingCapital.arOutstanding;
  const inventory = report.workingCapital.inventoryValue;
  const ap = report.workingCapital.apOutstanding;
  const gstPayable = report.gst.net > 0 ? report.gst.net : 0; // ITC credit isn't a liability
  const revenue = report.headline.revenue;
  const operatingProfit = report.pnl.operatingProfit;

  const currentAssets = cash + Math.max(ar, 0) + inventory;
  const currentLiabilities = ap + gstPayable;
  const totalAssets = bs.assets.total;
  const totalLiabilities = bs.liabilities.total;
  const equity = bs.equity.netWorth;

  const currentRatio = div(currentAssets, currentLiabilities);
  const quickRatio = div(cash + Math.max(ar, 0), currentLiabilities);
  const cashRatio = div(cash, currentLiabilities);
  const roa = div(operatingProfit, totalAssets);
  const assetTurnover = div(revenue, totalAssets);
  const revPerEmployee = div(revenue, headcount);
  const debtToEquity = div(totalLiabilities, equity);
  const equityRatio = div(equity, totalAssets);

  const groups: RatioGroup[] = [
    {
      title: 'Liquidity',
      note: 'Can the business cover its short-term obligations?',
      ratios: [
        {
          key: 'current',
          label: 'Current ratio',
          value: currentRatio === null ? null : round(currentRatio),
          unit: 'x',
          formula: 'Current assets ÷ current liabilities',
          tone: band(currentRatio, 1.5, 1),
          hint: '≥ 1.5 comfortable · < 1 a squeeze',
        },
        {
          key: 'quick',
          label: 'Quick ratio (acid test)',
          value: quickRatio === null ? null : round(quickRatio),
          unit: 'x',
          formula: '(Cash + receivables) ÷ current liabilities',
          tone: band(quickRatio, 1, 0.7),
          hint: 'Excludes inventory · ≥ 1 healthy',
        },
        {
          key: 'cash',
          label: 'Cash ratio',
          value: cashRatio === null ? null : round(cashRatio),
          unit: 'x',
          formula: 'Cash ÷ current liabilities',
          tone: band(cashRatio, 0.5, 0.2),
        },
        {
          key: 'wc',
          label: 'Working capital',
          value: round(currentAssets - currentLiabilities, 0),
          unit: '₹',
          formula: 'Current assets − current liabilities',
          tone: currentAssets - currentLiabilities >= 0 ? 'good' : 'warn',
        },
      ],
    },
    {
      title: 'Profitability',
      note: 'How much profit each rupee of sales and assets produces.',
      ratios: [
        {
          key: 'gross',
          label: 'Gross margin',
          value: report.headline.grossMarginPct,
          unit: '%',
          formula: '(Revenue − COGS) ÷ revenue',
          tone: band(report.headline.grossMarginPct, 40, 20),
        },
        {
          key: 'operating',
          label: 'Operating margin (EBITDA)',
          value: report.pnl.netMarginPct,
          unit: '%',
          formula: 'Operating profit ÷ revenue',
          tone: band(report.pnl.netMarginPct, 15, 5),
        },
        {
          key: 'roa',
          label: 'Return on assets',
          value: roa === null ? null : round(roa * 100, 1),
          unit: '%',
          formula: 'Operating profit ÷ total assets',
          tone: band(roa === null ? null : roa * 100, 10, 4),
          hint: 'FYTD profit on point-in-time assets',
        },
        {
          key: 'rev_emp',
          label: 'Revenue / employee',
          value: revPerEmployee === null ? null : round(revPerEmployee, 0),
          unit: '₹',
          formula: 'Revenue ÷ active staff',
          tone: 'neutral',
          hint: `${headcount} active staff`,
        },
      ],
    },
    {
      title: 'Efficiency',
      note: 'How quickly cash moves through the operating cycle.',
      ratios: [
        {
          key: 'dso',
          label: 'Days sales outstanding (DSO)',
          value: report.workingCapital.dso,
          unit: 'days',
          formula: 'AR ÷ revenue × 365',
          tone: band(report.workingCapital.dso, 45, 75, true),
          hint: 'Lower = collect faster',
        },
        {
          key: 'dpo',
          label: 'Days payable outstanding (DPO)',
          value: report.workingCapital.dpo,
          unit: 'days',
          formula: 'AP ÷ purchases × 365',
          tone: 'neutral',
          hint: 'Higher = hold cash longer',
        },
        {
          key: 'dio',
          label: 'Days inventory outstanding (DIO)',
          value: report.workingCapital.dio,
          unit: 'days',
          formula: 'Inventory ÷ COGS × 365',
          tone: band(report.workingCapital.dio, 45, 90, true),
        },
        {
          key: 'ccc',
          label: 'Cash conversion cycle',
          value: report.workingCapital.cashConversionCycle,
          unit: 'days',
          formula: 'DSO + DIO − DPO',
          tone: band(report.workingCapital.cashConversionCycle, 30, 75, true),
          hint: 'Lower = cash freed sooner',
        },
        {
          key: 'asset_turn',
          label: 'Asset turnover',
          value: assetTurnover === null ? null : round(assetTurnover),
          unit: 'x',
          formula: 'Revenue ÷ total assets',
          tone: 'neutral',
        },
      ],
    },
    {
      title: 'Leverage & solvency',
      note: 'How the business is financed (no formal debt is tracked yet — uses total liabilities).',
      ratios: [
        {
          key: 'd2e',
          label: 'Liabilities to equity',
          value: debtToEquity === null ? null : round(debtToEquity),
          unit: 'x',
          formula: 'Total liabilities ÷ equity',
          tone: band(debtToEquity, 1, 2, true),
          hint: 'Lower = less leveraged',
        },
        {
          key: 'equity_ratio',
          label: 'Equity ratio',
          value: equityRatio === null ? null : round(equityRatio * 100, 1),
          unit: '%',
          formula: 'Equity ÷ total assets',
          tone: band(equityRatio === null ? null : equityRatio * 100, 50, 30),
        },
      ],
    },
  ];

  return { fy, generatedAt: report.generatedAt, groups };
}
