import type * as React from 'react';

export interface HeroStat {
  label: string;
  value: string;
  tone?: 'default' | 'warning' | 'danger';
  icon?: React.ReactNode;
}

const TONE_TEXT: Record<NonNullable<HeroStat['tone']>, string> = {
  default: 'text-white',
  warning: 'text-amber-300',
  danger: 'text-red-300',
};

/**
 * Inventory command-deck hero — the same futuristic language as the dashboard
 * cockpit (ambient emerald aurora, technical grid, gradient title), but server
 * rendered and content-driven. Leans on the already-global `rc-*` ambient CSS,
 * so the dashboard route is untouched. Works in light + dark (panel is dark by
 * design, like the app shell's sidebar).
 */
export function InventoryHero({
  eyebrow,
  title,
  description,
  actions,
  stats,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: React.ReactNode;
  stats?: HeroStat[];
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0b1322] text-white shadow-pop">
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

      <div className="relative flex flex-col gap-5 p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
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
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>

      {stats && stats.length > 0 && (
        <div className="relative grid gap-px border-t border-white/10 bg-white/[0.06] sm:grid-cols-2 lg:grid-cols-3">
          {stats.map((s) => (
            <div key={s.label} className="flex items-center gap-3 bg-[#0b1322] px-6 py-4">
              {s.icon && (
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-400/10 text-emerald-300 ring-1 ring-inset ring-emerald-400/20 [&_svg]:size-[18px]">
                  {s.icon}
                </span>
              )}
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-[0.1em] text-slate-400">
                  {s.label}
                </div>
                <div
                  className={`truncate text-lg font-semibold tabular-nums ${TONE_TEXT[s.tone ?? 'default']}`}
                >
                  {s.value}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
