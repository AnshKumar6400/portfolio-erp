import { cn, formatINR } from '@/lib/utils';
import type { AgeingBucket, FinancialReport } from '@/server/queries/finance';

/** Section shell with a title and optional source/basis note. */
export function Section({
  title,
  note,
  children,
  className,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('space-y-3', className)}>
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">{title}</h2>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function MarginPill({ value }: { value: number }) {
  const good = value >= 0;
  return (
    <span
      className={cn(
        'ml-2 inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums',
        good ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700',
      )}
    >
      {value}% margin
    </span>
  );
}

function PnlRow({
  label,
  value,
  kind = 'line',
  margin,
}: {
  label: string;
  value: number;
  kind?: 'line' | 'subtotal' | 'total';
  margin?: number;
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 px-5 py-2.5',
        kind === 'subtotal' && 'border-t border-border/70 font-semibold',
        kind === 'total' && 'border-t-2 border-foreground/20 bg-accent/40 font-bold',
      )}
    >
      <span className={cn('text-sm', kind === 'line' && 'text-muted-foreground')}>
        {label}
        {margin !== undefined && <MarginPill value={margin} />}
      </span>
      <span
        className={cn(
          'tabular-nums',
          kind === 'total' ? 'text-lg' : 'text-sm',
          value < 0 ? 'text-red-600' : 'text-foreground',
        )}
      >
        {formatINR(value)}
      </span>
    </div>
  );
}

export function PnlStatement({ pnl }: { pnl: FinancialReport['pnl'] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <PnlRow label="Revenue (ex-GST, recognised)" value={pnl.revenue} kind="subtotal" />
      <PnlRow label="Less: Cost of materials (COGS)" value={-pnl.cogs} />
      <PnlRow
        label="Gross profit"
        value={pnl.grossProfit}
        kind="subtotal"
        margin={pnl.grossMarginPct}
      />
      <PnlRow label="Less: Vendor bills (ex-GST)" value={-pnl.vendorBills} />
      <PnlRow label="Less: Employee &amp; reimbursable expenses" value={-pnl.employeeExpenses} />
      <PnlRow
        label="Operating profit (EBITDA)"
        value={pnl.operatingProfit}
        kind="total"
        margin={pnl.netMarginPct}
      />
      <p className="border-t border-border/70 px-5 py-3 text-[11px] leading-relaxed text-muted-foreground">
        Revenue from submitted tax invoices, net of GST. COGS reflects inventory consumed into
        builds (₹0 until consumption is wired). Vendor bills and expenses are operating costs; their
        GST is input credit, shown under GST. Interest, depreciation and tax are not yet tracked, so
        operating profit ≈ EBITDA.
      </p>
    </div>
  );
}

function MetricLine({
  label,
  value,
  sign,
}: {
  label: string;
  value: number;
  sign?: '+' | '−';
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
      <span className="text-muted-foreground">
        {sign && <span className="mr-1 text-muted-foreground/70">{sign}</span>}
        {label}
      </span>
      <span className="tabular-nums text-foreground">{formatINR(value)}</span>
    </div>
  );
}

export function CashFlowCard({ cashFlow }: { cashFlow: FinancialReport['cashFlow'] }) {
  const sourceNote =
    cashFlow.cashSource === 'bank'
      ? 'Cash position from latest bank statement balances.'
      : cashFlow.cashSource === 'derived'
        ? 'Cash position derived from opening balances + receipts − payments (no bank statement on file).'
        : 'Cash position unavailable — upload a bank statement or set an opening balance.';
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <MetricLine label="Customer receipts" value={cashFlow.customerReceipts} sign="+" />
      <MetricLine label="Vendor payments" value={cashFlow.vendorPayments} sign="−" />
      <MetricLine label="Expense payouts" value={cashFlow.expensePayments} sign="−" />
      <div className="flex items-center justify-between gap-3 border-t border-border/70 px-5 py-2.5 font-semibold">
        <span className="text-sm">Net cash flow (FYTD)</span>
        <span
          className={cn('tabular-nums', cashFlow.net < 0 ? 'text-red-600' : 'text-emerald-600')}
        >
          {formatINR(cashFlow.net)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 border-t-2 border-foreground/20 bg-accent/40 px-5 py-2.5 font-bold">
        <span className="text-sm">Cash position</span>
        <span className="text-lg tabular-nums text-foreground">
          {formatINR(cashFlow.cashPosition)}
        </span>
      </div>
      <p className="border-t border-border/70 px-5 py-2.5 text-[11px] text-muted-foreground">
        {sourceNote}
      </p>
    </div>
  );
}

export function AgeingBars({ buckets, tone }: { buckets: AgeingBucket[]; tone: 'ar' | 'ap' }) {
  const total = buckets.reduce((s, b) => s + b.amount, 0) || 1;
  // Risk ramps with age: first bucket calm, last bucket hot.
  const colors =
    tone === 'ar'
      ? ['bg-emerald-500', 'bg-amber-400', 'bg-orange-500', 'bg-red-500']
      : ['bg-slate-400', 'bg-amber-400', 'bg-orange-500', 'bg-red-500'];
  return (
    <div className="space-y-2">
      {buckets.map((b, i) => (
        <div key={b.label} className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-xs text-muted-foreground">{b.label}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
            <div
              className={cn('h-full rounded-full', colors[i] ?? 'bg-slate-400')}
              style={{ width: `${Math.max((b.amount / total) * 100, b.amount > 0 ? 2 : 0)}%` }}
            />
          </div>
          <span className="w-28 shrink-0 text-right text-xs font-medium tabular-nums text-foreground">
            {formatINR(b.amount)}
          </span>
          <span className="w-6 shrink-0 text-right text-[11px] text-muted-foreground">
            {b.count}
          </span>
        </div>
      ))}
    </div>
  );
}

export function BarList({
  items,
  empty,
}: {
  items: Array<{ name: string; value: number }>;
  empty: string;
}) {
  if (items.length === 0) {
    return <p className="px-5 py-4 text-sm text-muted-foreground">{empty}</p>;
  }
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="space-y-2.5 p-5">
      {items.map((it) => (
        <div key={it.name} className="space-y-1">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="truncate text-foreground">{it.name}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {formatINR(it.value)}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-emerald-500"
              style={{ width: `${Math.max((it.value / max) * 100, 2)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function GstSummary({ gst }: { gst: FinancialReport['gst'] }) {
  const payable = gst.net >= 0;
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <MetricLine label="Output GST (on sales)" value={gst.output} />
      <MetricLine label="Input GST / ITC (on purchases)" value={gst.input} />
      <div className="flex items-center justify-between gap-3 border-t-2 border-foreground/20 bg-accent/40 px-5 py-2.5 font-bold">
        <span className="text-sm">{payable ? 'Net GST payable' : 'Net ITC credit'}</span>
        <span className="text-lg tabular-nums text-foreground">{formatINR(Math.abs(gst.net))}</span>
      </div>
      <p className="border-t border-border/70 px-5 py-2.5 text-[11px] text-muted-foreground">
        Output GST from submitted tax invoices; input GST from vendor bills. Indicative — reconcile
        against GSTR-1 / GSTR-2B before filing.
      </p>
    </div>
  );
}
