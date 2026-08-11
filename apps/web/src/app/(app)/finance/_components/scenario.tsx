'use client';

import { DRIVERS, SCENARIOS, type Scenario, type ScenarioModel } from '@/lib/scenario-model';
import { cn, formatINR } from '@/lib/utils';
import { setAssumption } from '@/server/actions/scenario';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

const SCENARIO_LABEL: Record<Scenario, string> = { base: 'Base', best: 'Best', worst: 'Worst' };

const compactINR = (n: number): string => {
  const abs = Math.abs(n);
  if (abs >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return formatINR(n, { decimals: 0 });
};

function Kpi({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'pos' | 'neg';
}) {
  return (
    <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          'mt-1 text-lg font-bold tabular-nums text-foreground',
          tone === 'pos' && 'text-emerald-700',
          tone === 'neg' && 'text-red-600',
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ScenarioSection({
  data,
  canEdit,
}: {
  data: ScenarioModel;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(!data.assumptionsSet);
  const [active, setActive] = useState<Scenario>('base');

  function save(driver: string, scenario: Scenario, value: number) {
    setError(null);
    startTransition(async () => {
      try {
        await setAssumption(driver, scenario, value);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not save assumption');
      }
    });
  }

  const k = data.kpis[active];
  const probSum = SCENARIOS.reduce((s, sc) => s + data.probabilities[sc], 0);
  const maxSwing = Math.max(1, ...data.tornado.map((t) => t.swing));

  return (
    <div className="space-y-4">
      {/* Assumptions editor */}
      {canEdit && (
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
              Driver assumptions
              {pending && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
            </span>
            <span className="text-xs text-muted-foreground">
              {data.assumptionsSet ? (open ? 'Hide' : 'Edit') : 'Tune the drivers to model →'}
            </span>
          </button>
          {open && (
            <div className="overflow-x-auto border-t border-border/70">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-2 text-left font-semibold">Driver</th>
                    {SCENARIOS.map((s) => (
                      <th key={s} className="px-3 py-2 text-right font-semibold">
                        {SCENARIO_LABEL[s]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {DRIVERS.map((d) => (
                    <tr key={d.key} className={cn(d.isProbability && 'bg-accent/30')}>
                      <td className="px-4 py-1.5">
                        <span className="font-medium text-foreground">{d.label}</span>
                        <span className="ml-1 text-[11px] text-muted-foreground">{d.unit}</span>
                      </td>
                      {SCENARIOS.map((s) => {
                        const cur = data.values[d.key]?.[s] ?? 0;
                        return (
                          <td key={s} className="px-3 py-1.5 text-right">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              defaultValue={cur}
                              disabled={pending}
                              aria-label={`${d.label} ${SCENARIO_LABEL[s]}`}
                              onBlur={(e) => {
                                const v = Number(e.target.value);
                                if (Number.isFinite(v) && v >= 0 && v !== cur) save(d.key, s, v);
                              }}
                              className="h-8 w-24 rounded-md border border-border bg-background px-2 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {error && <p className="px-4 pb-3 text-xs font-medium text-red-600">{error}</p>}
          {open && Math.round(probSum) !== 100 && (
            <p className="px-4 pb-3 text-xs text-amber-600">
              Scenario likelihoods total {Math.round(probSum)}% — they are normalised to 100% for
              the expected value.
            </p>
          )}
        </div>
      )}

      {/* Scenario toggle */}
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Scenario
        </span>
        <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
          {SCENARIOS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setActive(s)}
              className={cn(
                'rounded-md px-3 py-1 text-sm font-medium transition-colors',
                active === s
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {SCENARIO_LABEL[s]}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs text-muted-foreground">
          {Math.round((data.weights[active] ?? 0) * 100)}% likelihood
        </span>
      </div>

      {/* KPI cards for the active scenario */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="Modelled revenue" value={compactINR(k.revenue)} hint={`${k.headcount} FTE`} />
        <Kpi
          label="Operating profit"
          value={compactINR(k.operatingProfit)}
          hint={`${k.marginPct}% margin`}
          tone={k.operatingProfit >= 0 ? 'pos' : 'neg'}
        />
        <Kpi
          label="Break-even revenue"
          value={k.breakEvenRevenue === null ? '—' : compactINR(k.breakEvenRevenue)}
          hint={`${k.cmRatioPct}% contribution margin`}
        />
        <Kpi label="Revenue / employee" value={compactINR(k.revenuePerEmployee)} />
        <Kpi
          label="Contribution"
          value={compactINR(k.contribution)}
          hint="Revenue − variable cost"
        />
        <Kpi label="Fixed costs" value={compactINR(k.fixedCosts)} hint="Per year" />
      </div>

      {/* Probability-weighted expected value */}
      <div className="rounded-xl border border-emerald-600/30 bg-emerald-50/60 p-4 dark:bg-emerald-950/20">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
          Probability-weighted expected value
        </p>
        <div className="mt-2 grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <p className="text-lg font-bold tabular-nums text-foreground">
              {compactINR(data.expected.revenue)}
            </p>
            <p className="text-xs text-muted-foreground">Expected revenue</p>
          </div>
          <div>
            <p
              className={cn(
                'text-lg font-bold tabular-nums',
                data.expected.operatingProfit >= 0 ? 'text-emerald-700' : 'text-red-600',
              )}
            >
              {compactINR(data.expected.operatingProfit)}
            </p>
            <p className="text-xs text-muted-foreground">Expected operating profit</p>
          </div>
          <div className="text-xs text-muted-foreground sm:text-right">
            Weights ·{' '}
            {SCENARIOS.map(
              (s) => `${SCENARIO_LABEL[s]} ${Math.round((data.weights[s] ?? 0) * 100)}%`,
            ).join(' · ')}
          </div>
        </div>
      </div>

      {/* Tornado — driver sensitivity on operating profit */}
      <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
        <div className="flex items-center justify-between border-b border-border/70 px-4 py-2.5">
          <h3 className="text-sm font-semibold text-foreground">Driver sensitivity</h3>
          <span className="text-xs text-muted-foreground">
            Swing in operating profit · Worst → Best
          </span>
        </div>
        <div className="space-y-2.5 p-4">
          {data.tornado.map((t) => (
            <div key={t.key} className="grid grid-cols-[8rem_1fr_6rem] items-center gap-3 text-sm">
              <span className="truncate text-foreground">{t.label}</span>
              <div className="h-3 overflow-hidden rounded-full bg-accent">
                <div
                  className="h-full rounded-full bg-emerald-500/70"
                  style={{ width: `${Math.max(4, (t.swing / maxSwing) * 100)}%` }}
                />
              </div>
              <span className="text-right font-medium tabular-nums text-muted-foreground">
                {compactINR(t.swing)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Forward <span className="font-medium">assumptions</span>, not actuals. Revenue = headcount ×
        available hours × utilization × bill rate. Break-even = fixed costs ÷ contribution-margin
        ratio. Expected value weights each scenario by its likelihood. Sensitivity swings one driver
        Worst→Best with the rest at Base. Needs migration 0023.
      </p>
    </div>
  );
}
