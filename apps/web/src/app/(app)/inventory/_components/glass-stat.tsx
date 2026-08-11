import { cn } from '@/lib/utils';
import type * as React from 'react';

/**
 * Glass metric tile matching the dashboard cockpit tiles (emerald-ringed icon
 * chip, top accent + corner glow on hover), but server-rendered. Scoped to the
 * inventory route; the shared StatCard is left untouched.
 */
export function GlassStat({
  label,
  value,
  hint,
  icon,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-xl border border-border/70 bg-card p-5 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-emerald-400/40 hover:shadow-pop',
        className,
      )}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-6 -top-6 size-20 rounded-full bg-emerald-400/15 blur-2xl opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        aria-hidden
      />
      <div className="relative flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        {icon && (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500/15 to-emerald-500/5 text-emerald-600 ring-1 ring-inset ring-emerald-500/20 transition-all duration-300 [&_svg]:size-[18px] group-hover:ring-emerald-400/50 group-hover:shadow-[0_0_14px_-3px_rgb(16_185_129/0.55)] dark:text-emerald-300">
            {icon}
          </span>
        )}
      </div>
      <div className="relative mt-2 text-2xl font-bold tabular-nums tracking-tight text-foreground">
        {value}
      </div>
      {hint && <p className="relative mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
