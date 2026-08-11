import { StatCard } from '@/components/ui/stat-card';
import { requireRole } from '@/lib/auth';
import { ADMIN_ROLES } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { type BalanceSheet, getBalanceSheet } from '@/server/queries/balance-sheet';
import { ArrowLeft, Landmark, Scale, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'Balance Sheet — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

function BalanceRow({
  label,
  amount,
  note,
  kind = 'line',
}: {
  label: string;
  amount: number;
  note?: string;
  kind?: 'line' | 'total';
}) {
  return (
    <div
      className={cn(
        'px-5 py-2.5',
        kind === 'total' && 'border-t-2 border-foreground/20 bg-accent/40',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className={cn('text-sm', kind === 'total' ? 'font-bold' : 'text-muted-foreground')}>
          {label}
        </span>
        <span
          className={cn(
            'tabular-nums',
            kind === 'total' ? 'text-lg font-bold' : 'text-sm',
            amount < 0 ? 'text-red-600' : 'text-foreground',
          )}
        >
          {formatINR(amount)}
        </span>
      </div>
      {note && (
        <p className="mt-0.5 max-w-prose text-[11px] leading-relaxed text-muted-foreground">
          {note}
        </p>
      )}
    </div>
  );
}

function StatementCard({
  title,
  lines,
  totalLabel,
  total,
}: {
  title: string;
  lines: BalanceSheet['assets']['lines'];
  totalLabel: string;
  total: number;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <h3 className="border-b border-border/70 px-5 py-3 text-sm font-semibold text-foreground">
        {title}
      </h3>
      {lines.map((l) => (
        <BalanceRow key={l.label} label={l.label} amount={l.amount} note={l.note} />
      ))}
      <BalanceRow label={totalLabel} amount={total} kind="total" />
    </div>
  );
}

export default async function BalanceSheetPage() {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const bs = await getBalanceSheet();
  const asOf = new Date(bs.generatedAt);
  const balanced = Math.round(bs.assets.total - (bs.liabilities.total + bs.equity.netWorth));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <a
            href="/finance"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Back to Financial Reports
          </a>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
            CEO cockpit
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Balance Sheet</h1>
          <p className="text-sm text-muted-foreground">
            Indicative · as of{' '}
            {asOf.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        </div>
      </div>

      {/* Headline */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total assets"
          value={formatINR(bs.assets.total)}
          icon={<Wallet />}
          hint="Current assets, point-in-time"
        />
        <StatCard
          label="Total liabilities"
          value={formatINR(bs.liabilities.total)}
          icon={<Landmark />}
          hint="Current liabilities, point-in-time"
        />
        <StatCard
          label="Net worth (equity)"
          value={formatINR(bs.equity.netWorth)}
          icon={<Scale />}
          hint="Derived: assets − liabilities"
          trend={{
            value: bs.equity.netWorth >= 0 ? 'positive' : 'negative',
            direction: bs.equity.netWorth >= 0 ? 'up' : 'down',
          }}
        />
      </div>

      {/* Statement — Assets | Liabilities + Equity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <StatementCard
          title="Assets"
          lines={bs.assets.lines}
          totalLabel="Total assets"
          total={bs.assets.total}
        />
        <div className="space-y-6">
          <StatementCard
            title="Liabilities"
            lines={bs.liabilities.lines}
            totalLabel="Total liabilities"
            total={bs.liabilities.total}
          />
          <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
            <h3 className="border-b border-border/70 px-5 py-3 text-sm font-semibold text-foreground">
              Equity
            </h3>
            <BalanceRow
              label="Net worth (retained earnings + capital)"
              amount={bs.equity.netWorth}
              note={bs.equity.note}
            />
            <BalanceRow
              label="Total liabilities + equity"
              amount={bs.liabilities.total + bs.equity.netWorth}
              kind="total"
            />
          </div>
        </div>
      </div>

      {/* Reconciliation banner */}
      <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-foreground">
            Assets = Liabilities + Equity
          </span>
          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
            {balanced === 0 ? 'Balanced' : `Off by ${formatINR(balanced)}`}
          </span>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          This is an <strong>indicative</strong> balance sheet assembled from live transactional
          tables — not a statutory, double-entry statement. Equity is computed as the balancing
          residual (Net worth = Total assets − Total liabilities), so the sheet balances by
          construction. Fixed assets, loans, taxes payable, depreciation and prior-period reserves
          are not yet tracked. Reconcile against books of account before any filing.
        </p>
      </div>
    </div>
  );
}
