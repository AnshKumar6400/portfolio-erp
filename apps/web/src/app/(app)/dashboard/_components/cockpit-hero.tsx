'use client';

import { useEffect, useState } from 'react';

/**
 * Futuristic dashboard hero: a dark "command deck" panel with an ambient
 * emerald aurora, a faint technical grid, a live IST clock, and an optional
 * streamed strip of headline figures. Works in both light and dark themes (the
 * panel is intentionally dark, like the app shell's sidebar). All motion
 * inherits the global prefers-reduced-motion guard.
 *
 * `headlineSlot` is rendered as-is so the caller can stream it (a Suspense-
 * wrapped server component) without blocking the hero chrome / live clock.
 */
export function CockpitHero({
  eyebrow,
  title,
  description,
  headlineSlot,
}: {
  eyebrow: string;
  title: string;
  description: string;
  headlineSlot?: React.ReactNode;
}) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const time = now
    ? now.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : '--:--:--';
  const date = now
    ? now.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '';

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0b1322] text-white shadow-pop">
      {/* ambient layers */}
      <div className="pointer-events-none absolute inset-0 rc-grid-bg" aria-hidden />
      <div
        className="rc-aurora pointer-events-none absolute -left-24 -top-28 size-80 rounded-full bg-emerald-500/25 blur-3xl"
        aria-hidden
      />
      <div
        className="rc-aurora-slow pointer-events-none absolute -right-16 top-1/3 size-72 rounded-full bg-cyan-500/15 blur-3xl"
        aria-hidden
      />
      <div
        className="rc-shimmer pointer-events-none absolute inset-x-0 top-0 h-px opacity-70"
        aria-hidden
      />

      <div className="relative flex flex-col gap-6 p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-300">
            <span className="relative flex size-2">
              <span className="rc-glow-pulse absolute inline-flex size-2 rounded-full bg-emerald-400" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
            </span>
            {eyebrow}
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            <span className="bg-gradient-to-r from-white via-white to-emerald-200 bg-clip-text text-transparent">
              {title}
            </span>
          </h1>
          <p className="max-w-xl text-sm text-slate-300">{description}</p>
        </div>

        <div className="shrink-0 text-left lg:text-right">
          <div
            className="font-mono text-3xl font-semibold tabular-nums text-white"
            suppressHydrationWarning
          >
            {time}
          </div>
          <div
            className="mt-1 text-[11px] uppercase tracking-[0.12em] text-slate-400"
            suppressHydrationWarning
          >
            {date ? `${date} · IST` : 'Synchronising…'}
          </div>
        </div>
      </div>

      {headlineSlot && (
        <div className="relative grid gap-px border-t border-white/10 bg-white/[0.06] sm:grid-cols-3">
          {headlineSlot}
        </div>
      )}
    </section>
  );
}

/**
 * A single headline figure inside the hero strip. Presentational (no client
 * hooks) so it can be server-rendered and streamed into the hero's slot. The
 * `bg-[#0b1322]` over the strip's translucent grid creates the hairline rules.
 */
export function HeroStat({
  label,
  value,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 bg-[#0b1322] px-6 py-4">
      {icon && (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-400/10 text-emerald-300 ring-1 ring-inset ring-emerald-400/20 [&_svg]:size-[18px]">
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <div className="text-[11px] uppercase tracking-[0.1em] text-slate-400">{label}</div>
        <div className="truncate text-lg font-semibold tabular-nums text-white">{value}</div>
      </div>
    </div>
  );
}
