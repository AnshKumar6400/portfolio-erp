import { CardGrid } from '@/components/ui/card-grid';
import { StatCard } from '@/components/ui/stat-card';
import { Tabs } from '@/components/ui/tabs';
import { requireRole } from '@/lib/auth';
import { currentFy, fyLabel, recentFys } from '@/lib/fy';
import { ADMIN_ROLES } from '@/lib/roles';
import { formatINR } from '@/lib/utils';
import { getBudgetVsActual } from '@/server/queries/budget';
import { getCashForecast } from '@/server/queries/cash-forecast';
import { getFinancialReport } from '@/server/queries/finance';
import { getProfitability } from '@/server/queries/profitability';
import { getScenarioModel } from '@/server/queries/scenario';
import {
  ArrowLeftRight,
  ArrowRight,
  Boxes,
  Hourglass,
  Landmark,
  Percent,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { RevenueTrend } from '../dashboard/_components/revenue-trend';
import { BudgetSection } from './_components/budget';
import { CashForecastSection } from './_components/cash-forecast';
import { FinanceToolbar } from './_components/finance-toolbar';
import { ProfitabilitySection } from './_components/profitability';
import { ScenarioSection } from './_components/scenario';
import {
  AgeingBars,
  BarList,
  CashFlowCard,
  GstSummary,
  PnlStatement,
  Section,
} from './_components/sections';

export const metadata: Metadata = { title: 'Financial Reports — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

const CASH_HINT: Record<string, string> = {
  bank: 'Latest bank statement balances',
  derived: 'Derived: opening + receipts − payouts',
  none: 'No bank statement on file',
};

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ fy?: string }>;
}) {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const { fy: fyParam } = await searchParams;
  const fyOptions = recentFys(4);
  const fy = fyParam && fyOptions.includes(fyParam) ? fyParam : currentFy();
  const report = await getFinancialReport(fy);
  const forecast = await getCashForecast();
  const profitability = await getProfitability();
  const budget = await getBudgetVsActual(fy, {
    revenue: report.pnl.revenue,
    cogs: report.pnl.cogs,
    vendorBills: report.pnl.vendorBills,
    employeeExpenses: report.pnl.employeeExpenses,
    operatingProfit: report.pnl.operatingProfit,
  });
  const scenario = await getScenarioModel();
  const h = report.headline;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
            CEO cockpit
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Financial Reports</h1>
          <p className="text-sm text-muted-foreground">
            {fyLabel(fy)} · year-to-date · generated{' '}
            {new Date(report.generatedAt).toLocaleString('en-IN', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <a
              href="/finance/balance-sheet"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 transition-colors hover:text-emerald-700"
            >
              Balance sheet
              <ArrowRight className="size-3.5" />
            </a>
            <a
              href="/finance/ratios"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 transition-colors hover:text-emerald-700"
            >
              Financial ratios
              <ArrowRight className="size-3.5" />
            </a>
            <a
              href="/finance/assets"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 transition-colors hover:text-emerald-700"
            >
              Fixed assets
              <ArrowRight className="size-3.5" />
            </a>
            <a
              href="/finance/trial-balance"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 transition-colors hover:text-emerald-700"
            >
              Trial balance
              <ArrowRight className="size-3.5" />
            </a>
            <a
              href="/finance/gst-returns"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 transition-colors hover:text-emerald-700"
            >
              GST returns
              <ArrowRight className="size-3.5" />
            </a>
            <a
              href="/finance/receivables"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 transition-colors hover:text-emerald-700"
            >
              Receivables
              <ArrowRight className="size-3.5" />
            </a>
            <a
              href="/finance/cash-flow"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 transition-colors hover:text-emerald-700"
            >
              Cash-flow statement
              <ArrowRight className="size-3.5" />
            </a>
            <a
              href="/finance/payables"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 transition-colors hover:text-emerald-700"
            >
              Payables
              <ArrowRight className="size-3.5" />
            </a>
            <a
              href="/finance/gl"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 transition-colors hover:text-emerald-700"
            >
              General ledger
              <ArrowRight className="size-3.5" />
            </a>
            <a
              href="/finance/ledger"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 transition-colors hover:text-emerald-700"
            >
              Day book
              <ArrowRight className="size-3.5" />
            </a>
            <a
              href="/finance/tds"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 transition-colors hover:text-emerald-700"
            >
              TDS
              <ArrowRight className="size-3.5" />
            </a>
          </div>
        </div>
        <FinanceToolbar report={report} fyOptions={fyOptions} />
      </div>

      {/* Headline KPIs */}
      <CardGrid cols={3}>
        <StatCard
          label="Cash position"
          value={formatINR(h.cash)}
          icon={<Wallet />}
          hint={CASH_HINT[report.cashFlow.cashSource]}
        />
        <StatCard
          label="Revenue (FYTD, ex-GST)"
          value={formatINR(h.revenue)}
          icon={<TrendingUp />}
          hint={`${report.invoices.count} tax invoices`}
        />
        <StatCard
          label="Gross margin"
          value={`${h.grossMarginPct}%`}
          icon={<Percent />}
          hint={`Gross profit ${formatINR(h.grossProfit)}`}
          trend={{ value: formatINR(h.grossProfit), direction: h.grossProfit >= 0 ? 'up' : 'down' }}
        />
        <StatCard
          label="Operating profit (EBITDA)"
          value={formatINR(h.netProfit)}
          icon={<Landmark />}
          hint={`${h.netMarginPct}% net margin`}
          trend={{ value: `${h.netMarginPct}%`, direction: h.netProfit >= 0 ? 'up' : 'down' }}
        />
        <StatCard
          label="Net cash flow (FYTD)"
          value={formatINR(h.netCashFlow)}
          icon={<ArrowLeftRight />}
          hint="Receipts − payouts"
          trend={{
            value: h.netCashFlow >= 0 ? 'positive' : 'negative',
            direction: h.netCashFlow >= 0 ? 'up' : 'down',
          }}
        />
        <StatCard
          label="Runway"
          value={h.runwayMonths === null ? 'Cash-flow positive' : `${h.runwayMonths} months`}
          icon={<Hourglass />}
          hint={h.runwayMonths === null ? 'No net burn (trailing 90d)' : 'At current burn rate'}
        />
      </CardGrid>

      {/* Main content tabs */}
      <Tabs
        aria-label="Finance sections"
        items={[
          {
            id: 'forecast',
            label: 'Forecast',
            content: (
              <div className="space-y-6">
                <Section
                  title="Cash-flow forecast"
                  note="13-week direct-method projection · runway from open AR/AP + expense run-rate"
                >
                  <CashForecastSection forecast={forecast} />
                </Section>
                <Section
                  title="Working capital &amp; liquidity"
                  note="Where cash is tied up — collect faster, pay smarter"
                >
                  <CardGrid cols={4}>
                    <StatCard
                      label="Receivables (AR)"
                      value={formatINR(report.workingCapital.arOutstanding)}
                      hint={`DSO ${report.workingCapital.dso} days`}
                    />
                    <StatCard
                      label="Payables (AP)"
                      value={formatINR(report.workingCapital.apOutstanding)}
                      hint={`DPO ${report.workingCapital.dpo} days`}
                    />
                    <StatCard
                      label="Inventory value"
                      value={formatINR(report.workingCapital.inventoryValue)}
                      icon={<Boxes />}
                      hint={`DIO ${report.workingCapital.dio} days`}
                    />
                    <StatCard
                      label="Cash conversion cycle"
                      value={`${report.workingCapital.cashConversionCycle} days`}
                      hint="DSO + DIO − DPO"
                    />
                  </CardGrid>
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-foreground">
                          Receivables ageing
                        </h3>
                        <span className="text-xs text-muted-foreground">
                          {report.invoices.overdueCount} overdue ·{' '}
                          {formatINR(report.invoices.overdueValue)}
                        </span>
                      </div>
                      <AgeingBars buckets={report.workingCapital.arBuckets} tone="ar" />
                    </div>
                    <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
                      <h3 className="mb-3 text-sm font-semibold text-foreground">
                        Payables ageing
                      </h3>
                      <AgeingBars buckets={report.workingCapital.apBuckets} tone="ap" />
                    </div>
                  </div>
                </Section>
              </div>
            ),
          },
          {
            id: 'statements',
            label: 'Statements',
            content: (
              <Tabs
                aria-label="Financial statements"
                items={[
                  {
                    id: 'pnl',
                    label: 'Profit & Loss',
                    content: (
                      <div className="space-y-1.5">
                        <p className="text-xs text-muted-foreground">
                          Accrual basis, ex-GST · fiscal year to date
                        </p>
                        <PnlStatement pnl={report.pnl} />
                      </div>
                    ),
                  },
                  {
                    id: 'cash',
                    label: 'Cash flow',
                    content: (
                      <div className="space-y-1.5">
                        <p className="text-xs text-muted-foreground">Cash basis · FYTD</p>
                        <CashFlowCard cashFlow={report.cashFlow} />
                      </div>
                    ),
                  },
                  {
                    id: 'gst',
                    label: 'GST',
                    content: (
                      <div className="space-y-1.5">
                        <p className="text-xs text-muted-foreground">Output vs input credit</p>
                        <GstSummary gst={report.gst} />
                      </div>
                    ),
                  },
                ]}
              />
            ),
          },
          {
            id: 'profitability',
            label: 'Profitability',
            content: (
              <Section
                title="Profitability"
                note="Project & customer margin · contract − (labour + materials)"
              >
                <ProfitabilitySection data={profitability} canEdit />
              </Section>
            ),
          },
          {
            id: 'budget',
            label: 'Budget',
            content: (
              <Section
                title="Budget vs Actual"
                note="Plan-vs-actual variance · annual budget pro-rated to date · favorable / unfavorable"
              >
                <BudgetSection data={budget} fy={fy} canEdit />
              </Section>
            ),
          },
          {
            id: 'scenario',
            label: 'Scenario',
            content: (
              <Section
                title="Scenario &amp; unit economics"
                note="Driver-based Base / Best / Worst · expected value · contribution-margin break-even"
              >
                <ScenarioSection data={scenario} canEdit />
              </Section>
            ),
          },
          {
            id: 'revenue',
            label: 'Revenue',
            content: (
              <Section title="Revenue analytics" note="Trend, customer concentration, business mix">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                  <div className="lg:col-span-1">
                    <RevenueTrend points={report.revenueAnalytics.monthly} />
                  </div>
                  <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
                    <h3 className="border-b border-border/70 px-5 py-3 text-sm font-semibold text-foreground">
                      Top customers
                    </h3>
                    <BarList
                      items={report.revenueAnalytics.topCustomers.map((c) => ({
                        name: c.name,
                        value: c.revenue,
                      }))}
                      empty="No invoiced revenue this year yet."
                    />
                  </div>
                  <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
                    <h3 className="border-b border-border/70 px-5 py-3 text-sm font-semibold text-foreground">
                      Revenue by business unit
                    </h3>
                    <BarList
                      items={report.revenueAnalytics.byBusinessUnit.map((u) => ({
                        name: u.unit,
                        value: u.revenue,
                      }))}
                      empty="No item-linked revenue to attribute yet."
                    />
                  </div>
                </div>
              </Section>
            ),
          },
        ]}
      />
    </div>
  );
}
