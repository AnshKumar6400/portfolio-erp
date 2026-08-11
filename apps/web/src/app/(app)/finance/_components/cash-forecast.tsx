import { cn, formatINR } from '@/lib/utils';
import type { CashForecast } from '@/server/queries/cash-forecast';
import { AlertTriangle, ShieldCheck } from 'lucide-react';

/**
 * 13-week cash-flow forecast — runway callout + running-balance chart + weekly
 * table. Pure presentational (server component). Projections, not actuals.
 */
export function CashForecastSection({ forecast: f }: { forecast: CashForecast }) {
  if (f.series.length === 0) {
    return (
      <div className="rounded-xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
        Forecast unavailable — needs a bank statement (opening cash) plus open invoices / bills.
      </div>
    );
  }

  const negative = f.runwayWeeks !== null;
  const runwayLabel =
    f.runwayWeeks === null
      ? 'Cash stays positive through all 13 weeks'
      : `Cash turns negative in week ${f.runwayWeeks + 1} (${f.series[f.runwayWeeks]?.label})`;

  // Chart over opening + 13 weekly balances.
  const points = [f.openingCash, ...f.series.map((w) => w.balance)];
  const n = points.length;
  const W = 720;
  const H = 150;
  const pad = 12;
  const hi = Math.max(...points, 0);
  const lo = Math.min(...points, 0);
  const span = hi - lo || 1;
  const x = (i: number) => pad + (i / (n - 1)) * (W - pad * 2);
  const y = (v: number) => H - pad - ((v - lo) / span) * (H - pad * 2);
  const line = points
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
    .join(' ');
  const area = `${line} L ${x(n - 1).toFixed(1)} ${(H - pad).toFixed(1)} L ${x(0).toFixed(1)} ${(H - pad).toFixed(1)} Z`;
  const zeroY = y(0);
  const stroke = negative ? 'rgb(220 38 38)' : 'rgb(16 185 129)';

  return (
    <div className="space-y-4">
      {/* Headline: runway + cash bookends */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div
          className={cn(
            'flex items-center gap-3 rounded-xl border p-4 shadow-card sm:col-span-1',
            negative ? 'border-red-500/30 bg-red-50/50' : 'border-emerald-500/30 bg-emerald-50/40',
          )}
        >
          <span
            className={cn(
              'flex size-9 shrink-0 items-center justify-center rounded-lg [&_svg]:size-5',
              negative ? 'bg-red-100 text-red-600' : 'bg-emerald-100 text-emerald-600',
            )}
          >
            {negative ? <AlertTriangle /> : <ShieldCheck />}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Runway
            </p>
            <p className="truncate text-sm font-semibold text-foreground">{runwayLabel}</p>
          </div>
        </div>
        <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
          <p className="text-xs text-muted-foreground">Opening cash</p>
          <p className="text-lg font-bold tabular-nums text-foreground">
            {formatINR(f.openingCash)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {f.cashSource === 'bank' ? 'Latest bank balance' : 'No bank statement on file'}
          </p>
        </div>
        <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
          <p className="text-xs text-muted-foreground">Projected ending cash (13 wk)</p>
          <p
            className={cn(
              'text-lg font-bold tabular-nums',
              f.endingBalance < 0 ? 'text-red-600' : 'text-foreground',
            )}
          >
            {formatINR(f.endingBalance)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            Low: {formatINR(f.lowestBalance)} · wk {f.lowestWeekIndex + 1}
          </p>
        </div>
      </div>

      {/* Running-balance chart */}
      <div className="overflow-hidden rounded-xl border border-border/70 bg-card p-4 shadow-card">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-40 w-full"
          role="img"
          aria-label="Projected cash balance over 13 weeks"
        >
          <title>13-week cash balance</title>
          <defs>
            <linearGradient id="rc-cf-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
              <stop offset="100%" stopColor={stroke} stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* zero baseline */}
          <line
            x1={pad}
            y1={zeroY}
            x2={W - pad}
            y2={zeroY}
            stroke="currentColor"
            strokeDasharray="4 4"
            className="text-border"
          />
          <path d={area} fill="url(#rc-cf-fill)" />
          <path
            d={line}
            fill="none"
            stroke={stroke}
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <p className="mt-1 text-center text-[11px] text-muted-foreground">
          Projected bank balance · opening → week 13
        </p>
      </div>

      {/* Weekly table */}
      <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
        <table className="w-full min-w-[480px] text-sm">
          <thead>
            <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-4 py-2 text-left font-semibold">Week</th>
              <th className="px-4 py-2 text-right font-semibold">Inflows</th>
              <th className="px-4 py-2 text-right font-semibold">Outflows</th>
              <th className="px-4 py-2 text-right font-semibold">Net</th>
              <th className="px-4 py-2 text-right font-semibold">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {f.series.map((w) => (
              <tr key={w.index} className={cn(w.balance < 0 && 'bg-red-50/40')}>
                <td className="px-4 py-2 text-muted-foreground">
                  <span className="font-medium text-foreground">W{w.index + 1}</span> · {w.label}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-emerald-700">
                  {w.inflow > 0 ? formatINR(w.inflow) : '—'}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                  {w.outflow > 0 ? `(${formatINR(w.outflow)})` : '—'}
                </td>
                <td
                  className={cn(
                    'px-4 py-2 text-right tabular-nums',
                    w.net < 0 ? 'text-red-600' : 'text-foreground',
                  )}
                >
                  {formatINR(w.net)}
                </td>
                <td
                  className={cn(
                    'px-4 py-2 text-right font-semibold tabular-nums',
                    w.balance < 0 ? 'text-red-600' : 'text-foreground',
                  )}
                >
                  {formatINR(w.balance)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Direct-method projection: inflows from open invoices at their expected collection date
        (invoice date + customer terms); outflows from open vendor bills at due date plus a
        trailing-90-day expense run-rate of {formatINR(f.weeklyOpex)}/week. Overdue items land in
        week 1. Projection only — not a commitment.
      </p>
    </div>
  );
}
