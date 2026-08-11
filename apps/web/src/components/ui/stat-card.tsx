import { cn } from '@/lib/utils';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type * as React from 'react';

/**
 * Premium metric tile for dashboards and summary strips. Shows a label, a
 * large tabular value, an optional leading icon in an accent chip, an optional
 * trend pill, and a muted hint line. Hovers lift to the pop shadow.
 */
export function StatCard({
  label,
  value,
  hint,
  icon,
  trend,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  trend?: { value: string; direction: 'up' | 'down' | 'neutral' };
  className?: string;
}) {
  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-xl border border-border/70 bg-card p-4 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-pop sm:p-5',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        {icon && (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-[18px]">
            {icon}
          </span>
        )}
      </div>
      <div className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-foreground">
        {value}
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        {trend && (
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-xs font-semibold',
              trend.direction === 'up' && 'bg-emerald-50 text-emerald-700',
              trend.direction === 'down' && 'bg-red-50 text-red-700',
              trend.direction === 'neutral' && 'bg-secondary text-secondary-foreground',
            )}
          >
            {trend.direction === 'up' && <TrendingUp className="size-3" />}
            {trend.direction === 'down' && <TrendingDown className="size-3" />}
            {trend.value}
          </span>
        )}
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}
