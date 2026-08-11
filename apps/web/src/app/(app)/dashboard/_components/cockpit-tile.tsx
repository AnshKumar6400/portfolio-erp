'use client';

import { formatINR } from '@/lib/utils';
import { useEffect, useState } from 'react';

/**
 * Futuristic metric tile: glass surface, emerald glow on hover, and a truthful
 * count-up that animates from zero to the real value on mount (numeric tiles
 * only). Non-numeric tiles (e.g. a status string) render as-is. Reduced-motion
 * users see the final value immediately. Scoped to the dashboard — the shared
 * StatCard is left untouched so the rest of the app is unaffected.
 */
export function CockpitTile({
  label,
  displayValue,
  numericValue,
  format,
  icon,
  hint,
}: {
  label: string;
  displayValue: string;
  numericValue: number | null;
  format: 'inr' | 'text';
  icon: React.ReactNode;
  hint?: string;
}) {
  // First paint matches the server (the real value) to avoid hydration drift.
  const [shown, setShown] = useState(displayValue);

  useEffect(() => {
    if (numericValue === null) return;
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;

    const fmt = (n: number) => (format === 'inr' ? formatINR(n) : String(Math.round(n)));
    const duration = 850;
    const start = performance.now();
    let raf = 0;

    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      // easeOutExpo for a snappy, decelerating count.
      const eased = p === 1 ? 1 : 1 - 2 ** (-10 * p);
      if (p < 1) {
        setShown(fmt(numericValue * eased));
        raf = requestAnimationFrame(tick);
      } else {
        setShown(displayValue); // land exactly on the formatted truth
      }
    };

    setShown(fmt(0));
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [numericValue, displayValue, format]);

  return (
    <div className="group relative overflow-hidden rounded-xl border border-border/70 bg-card p-5 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-emerald-400/40 hover:shadow-pop">
      {/* top accent line */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        aria-hidden
      />
      {/* corner glow */}
      <div
        className="pointer-events-none absolute -right-6 -top-6 size-20 rounded-full bg-emerald-400/15 blur-2xl opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        aria-hidden
      />

      <div className="relative flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500/15 to-emerald-500/5 text-emerald-600 ring-1 ring-inset ring-emerald-500/20 transition-all duration-300 [&_svg]:size-[18px] group-hover:ring-emerald-400/50 group-hover:shadow-[0_0_14px_-3px_rgb(16_185_129/0.55)] dark:text-emerald-300">
          {icon}
        </span>
      </div>
      <div className="relative mt-2 text-2xl font-bold tabular-nums tracking-tight text-foreground">
        {shown}
      </div>
      {hint && <p className="relative mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
