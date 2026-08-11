import { CardGrid } from '@/components/ui/card-grid';
import { StatCard } from '@/components/ui/stat-card';
import { requireRole } from '@/lib/auth';
import { currentFy, fyLabel, recentFys } from '@/lib/fy';
import { ADMIN_ROLES } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { getCashFlowStatement } from '@/server/queries/cash-flow-statement';
import { ArrowLeftRight, ChevronLeft, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'Cash-Flow Statement — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

const SOURCE_NOTE: Record<'bank' | 'derived' | 'none', string> = {
  bank: 'Closing cash from latest bank statement balances.',
  derived: 'Closing cash derived from opening balances + receipts − payments.',
  none: 'No bank statement or opening cash on file — figures are indicative.',
};

function Line({
  label,
  value,
  sign,
  strong,
  muted,
  note,
}: {
  label: string;
  value: number;
  sign?: '+' | '−';
  strong?: boolean;
  muted?: boolean;
  note?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 px-4 py-2.5 text-sm',
        strong && 'bg-accent/40 font-semibold',
      )}
    >
      <span className={cn(muted ? 'text-muted-foreground' : 'text-foreground')}>
        {label}
        {note && <span className="block text-[11px] text-muted-foreground">{note}</span>}
      </span>
      <span
        className={cn(
          'shrink-0 tabular-nums',
          strong ? 'text-foreground' : muted ? 'text-muted-foreground' : 'text-foreground',
        )}
      >
        {sign === '−' ? '−' : sign === '+' ? '+' : ''}
        {formatINR(Math.abs(value))}
      </span>
    </div>
  );
}

export default async function CashFlowPage({
  searchParams,
}: {
  searchParams: Promise<{ fy?: string }>;
}) {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const { fy: fyParam } = await searchParams;
  const fyOptions = recentFys(4);
  const fy = fyParam && fyOptions.includes(fyParam) ? fyParam : currentFy();
  const c = await getCashFlowStatement(fy);

  const maxFlow = Math.max(...c.months.map((m) => Math.max(m.receipts, m.payments)), 1);
  const hasMemo = c.memo.capex > 0 || c.memo.disposalProceeds > 0;

  return (
    <div className="space-y-6">
      <Link
        href="/finance"
        className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Back to Financial Reports
      </Link>

      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
          CEO cockpit
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Cash-flow statement</h1>
        <p className="text-sm text-muted-foreground">
          {fyLabel(fy)} · direct method · as of{' '}
          {new Date(c.generatedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
        </p>
      </div>

      <CardGrid cols={4}>
        <StatCard
          label="Opening cash"
          value={formatINR(c.openingCash)}
          icon={<Wallet />}
          hint="Estimated at 1 Apr"
        />
        <StatCard
          label="Operating cash flow"
          value={formatINR(c.operating.net)}
          icon={c.operating.net >= 0 ? <TrendingUp /> : <TrendingDown />}
          hint="Receipts − payments (FYTD)"
          trend={{
            value: c.operating.net >= 0 ? 'inflow' : 'outflow',
            direction: c.operating.net >= 0 ? 'up' : 'down',
          }}
        />
        <StatCard
          label="Net change in cash"
          value={formatINR(c.netChange)}
          icon={<ArrowLeftRight />}
          hint="Closing − opening"
          trend={{
            value: c.netChange >= 0 ? 'up' : 'down',
            direction: c.netChange >= 0 ? 'up' : 'down',
          }}
        />
        <StatCard
          label="Closing cash"
          value={formatINR(c.closingCash)}
          icon={<Wallet />}
          hint="Current position"
        />
      </CardGrid>

      {/* Statement */}
      <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
        <div className="border-b border-border/70 px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">Statement of cash flows</h3>
        </div>
        <div className="divide-y divide-border/70">
          <Line label="Opening cash & bank" value={c.openingCash} muted note="Estimated, 1 Apr" />

          <div className="bg-muted/30 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Operating activities
          </div>
          <Line label="Receipts from customers" value={c.operating.customerReceipts} sign="+" />
          <Line label="Payments to suppliers" value={c.operating.supplierPayments} sign="−" />
          <Line
            label="Payments for expenses & payroll"
            value={c.operating.expensePayments}
            sign="−"
          />
          <Line label="Net cash from operating activities" value={c.operating.net} strong />

          <div className="bg-muted/30 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Investing, financing &amp; other
          </div>
          <Line
            label="Other movements (net)"
            value={c.otherMovements}
            sign={c.otherMovements >= 0 ? '+' : '−'}
            note={
              hasMemo
                ? `Incl. capex ${formatINR(c.memo.capex)}${
                    c.memo.disposalProceeds > 0
                      ? ` · disposals ${formatINR(c.memo.disposalProceeds)}`
                      : ''
                  } from the asset register`
                : 'Investing, financing, taxes & unexplained movement'
            }
          />

          <Line label="Closing cash & bank" value={c.closingCash} strong />
        </div>
      </div>

      {/* Monthly operating cash flow */}
      <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
        <div className="border-b border-border/70 px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">Monthly operating cash flow</h3>
        </div>
        <table className="w-full min-w-[600px] text-sm">
          <thead>
            <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-4 py-2 text-left font-semibold">Month</th>
              <th className="px-4 py-2 text-right font-semibold">Receipts</th>
              <th className="px-4 py-2 text-right font-semibold">Payments</th>
              <th className="px-4 py-2 text-right font-semibold">Net</th>
              <th className="w-40 px-4 py-2 text-left font-semibold">Flow</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {c.months.map((m) => {
              const empty = m.receipts === 0 && m.payments === 0;
              return (
                <tr key={m.key} className={cn(empty && 'opacity-45')}>
                  <td className="px-4 py-2 text-foreground">{m.label}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-emerald-700">
                    {m.receipts > 0 ? formatINR(m.receipts) : '—'}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-red-600">
                    {m.payments > 0 ? formatINR(m.payments) : '—'}
                  </td>
                  <td
                    className={cn(
                      'px-4 py-2 text-right font-medium tabular-nums',
                      m.net >= 0 ? 'text-foreground' : 'text-red-600',
                    )}
                  >
                    {empty ? '—' : formatINR(m.net)}
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex h-2 items-center gap-0.5">
                      <div className="flex flex-1 justify-end">
                        <div
                          className="h-2 rounded-l-full bg-red-400"
                          style={{ width: `${(m.payments / maxFlow) * 100}%` }}
                        />
                      </div>
                      <div className="flex flex-1 justify-start">
                        <div
                          className="h-2 rounded-r-full bg-emerald-500"
                          style={{ width: `${(m.receipts / maxFlow) * 100}%` }}
                        />
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Direct-method cash flow. Operating activities are actual receipts and payments. Opening cash
        is reconstructed from opening balances and pre-year flows (an estimate when no statutory
        opening balance is on file). "Other movements" is a single balancing line — investing
        (capex/disposals), financing and tax remittances — so the statement always ties to the cash
        position. {SOURCE_NOTE[c.cashSource]} Confirm with your CA before relying on it.
      </p>
    </div>
  );
}
