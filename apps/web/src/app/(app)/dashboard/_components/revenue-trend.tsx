import { cn, formatINR } from '@/lib/utils';
import type { RevenuePoint } from '@/server/queries/dashboard';
import { TrendingDown, TrendingUp } from 'lucide-react';

/**
 * Dependency-free revenue sparkline: a gradient area + emerald line traced in
 * on first paint (pathLength-normalised, reduced-motion safe). Pure SVG, server
 * rendered. Every point is real data from getRevenueTrend.
 */
export function RevenueTrend({ points }: { points: RevenuePoint[] }) {
  const n = points.length;
  const totals = points.map((p) => p.total);
  const max = Math.max(...totals, 1);
  const W = 320;
  const H = 88;
  const pad = 10;
  const x = (i: number) => (n <= 1 ? W / 2 : pad + (i / (n - 1)) * (W - pad * 2));
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2);

  const line = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(p.total).toFixed(1)}`)
    .join(' ');
  const area = `${line} L ${x(n - 1).toFixed(1)} ${(H - pad).toFixed(1)} L ${x(0).toFixed(1)} ${(H - pad).toFixed(1)} Z`;

  const latest = totals[n - 1] ?? 0;
  const prev = totals[n - 2] ?? 0;
  const delta = prev > 0 ? ((latest - prev) / prev) * 100 : null;
  const up = (delta ?? 0) >= 0;

  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <div className="flex items-start justify-between gap-3 px-5 pt-4">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <span
              className="rc-glow-pulse inline-flex size-2 rounded-full bg-emerald-500"
              aria-hidden
            />
            Revenue trend
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Tax invoices · last {n} months</p>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold tabular-nums text-foreground">{formatINR(latest)}</div>
          {delta !== null && (
            <span
              className={cn(
                'inline-flex items-center gap-1 text-xs font-semibold',
                up ? 'text-emerald-600' : 'text-red-600',
              )}
            >
              {up ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
              {Math.abs(delta).toFixed(1)}% MoM
            </span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="mt-3 h-24 w-full"
        role="img"
        aria-label={`Revenue over the last ${n} months, latest ${formatINR(latest)}`}
      >
        <title>Revenue trend</title>
        <defs>
          <linearGradient id="rc-rev-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgb(16 185 129)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="rgb(16 185 129)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#rc-rev-fill)" />
        <path
          d={line}
          fill="none"
          stroke="rgb(16 185 129)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          pathLength={1}
          className="rc-spark-draw"
        />
        <circle
          cx={x(n - 1)}
          cy={y(latest)}
          r={3.5}
          fill="rgb(16 185 129)"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <div className="flex justify-between px-5 pb-3 text-[10px] uppercase tracking-wider text-muted-foreground">
        {points.map((p, i) => (
          <span key={`${p.label}-${i}`}>{p.label}</span>
        ))}
      </div>
    </div>
  );
}
