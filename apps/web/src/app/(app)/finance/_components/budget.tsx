'use client';

import { cn, formatINR } from '@/lib/utils';
import { setBudget } from '@/server/actions/budget';
import type { BudgetVsActual } from '@/server/queries/budget';
import { Loader2, TrendingDown, TrendingUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

/** Categories the CEO enters a budget against (derived rows are read-only). */
const EDIT_FIELDS: { key: string; label: string }[] = [
  { key: 'revenue', label: 'Revenue' },
  { key: 'cogs', label: 'COGS / materials' },
  { key: 'vendor_bills', label: 'Vendor bills' },
  { key: 'employee_expenses', label: 'Employee expenses' },
];

const signed = (n: number): string => `${n >= 0 ? '+' : '−'}${formatINR(Math.abs(n))}`;

export function BudgetSection({
  data,
  fy,
  canEdit,
}: {
  data: BudgetVsActual;
  fy: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(!data.budgetSet);

  function save(category: string, value: number) {
    setError(null);
    startTransition(async () => {
      try {
        await setBudget(fy, category, value);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not save budget');
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* Budget entry */}
      {canEdit && (
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
              Annual budget · {fy}
              {pending && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
            </span>
            <span className="text-xs text-muted-foreground">
              {data.budgetSet ? (open ? 'Hide' : 'Edit') : 'Set a budget to track variance →'}
            </span>
          </button>
          {open && (
            <div className="grid grid-cols-2 gap-3 border-t border-border/70 p-4 sm:grid-cols-4">
              {EDIT_FIELDS.map(({ key, label }) => (
                <div key={key} className="space-y-1">
                  <label
                    htmlFor={`budget-${key}`}
                    className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                  >
                    {label} ₹/yr
                  </label>
                  <input
                    id={`budget-${key}`}
                    type="number"
                    min="0"
                    step="any"
                    defaultValue={data.budgets[key] ?? 0}
                    disabled={pending}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 0 && v !== (data.budgets[key] ?? 0))
                        save(key, v);
                    }}
                    className="h-8 w-full rounded-md border border-border bg-background px-2 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
              ))}
            </div>
          )}
          {error && <p className="px-4 pb-3 text-xs font-medium text-red-600">{error}</p>}
        </div>
      )}

      {!data.budgetSet ? (
        <p className="rounded-xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
          No budget entered for {fy} yet. Set annual targets above to track variance against
          actuals.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
          <table className="w-full min-w-[680px] text-sm">
            <thead>
              <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-left font-semibold">Category</th>
                <th className="px-4 py-2 text-right font-semibold">Annual budget</th>
                <th className="px-4 py-2 text-right font-semibold">
                  Budget to date
                  <span className="ml-1 font-normal normal-case">({data.elapsedPct}%)</span>
                </th>
                <th className="px-4 py-2 text-right font-semibold">Actual (FYTD)</th>
                <th className="px-4 py-2 text-right font-semibold">Variance</th>
                <th className="px-4 py-2 text-right font-semibold">Var %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {data.lines.map((l) => {
                const tone = l.favorable ? 'text-emerald-700' : 'text-red-600';
                return (
                  <tr
                    key={l.key}
                    className={cn(
                      l.kind === 'profit' && 'border-t-2 border-foreground/15 bg-accent/30',
                    )}
                  >
                    <td className="px-4 py-2">
                      <span
                        className={cn(
                          'font-medium text-foreground',
                          l.kind === 'profit' && 'font-semibold',
                        )}
                      >
                        {l.label}
                      </span>
                      {!l.editable && (
                        <span className="ml-1.5 text-[11px] text-muted-foreground">derived</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                      {formatINR(l.annualBudget)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                      {formatINR(l.budgetToDate)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-foreground">
                      {formatINR(l.actual)}
                    </td>
                    <td className={cn('px-4 py-2 text-right font-medium tabular-nums', tone)}>
                      <span className="inline-flex items-center justify-end gap-1">
                        {l.favorable ? (
                          <TrendingUp className="size-3.5" />
                        ) : (
                          <TrendingDown className="size-3.5" />
                        )}
                        {signed(l.variance)}
                      </span>
                    </td>
                    <td className={cn('px-4 py-2 text-right font-semibold tabular-nums', tone)}>
                      {l.variancePct > 0 ? '+' : ''}
                      {l.variancePct}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Budget to date = annual budget × {data.elapsedPct}% of {fy} elapsed. Variance = actual −
        budget to date; <span className="text-emerald-700">favorable</span> = ahead on income or
        under on cost, <span className="text-red-600">unfavorable</span> = behind. Operating profit
        is derived (budget revenue − budgeted costs). Needs migration 0022.
      </p>
    </div>
  );
}
