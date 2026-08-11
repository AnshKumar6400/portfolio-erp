'use client';

import type { AppRole } from '@/lib/auth';
import { cn, formatINR } from '@/lib/utils';
import { setLaborRate } from '@/server/actions/labor-rates';
import type { Profitability } from '@/server/queries/profitability';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

const RATE_ROLES: { role: AppRole; label: string }[] = [
  { role: 'engineer', label: 'Engineer' },
  { role: 'manager', label: 'Manager' },
  { role: 'ceo', label: 'CEO' },
];

function marginClass(pctValue: number): string {
  if (pctValue < 0) return 'text-red-600';
  if (pctValue < 20) return 'text-amber-600';
  return 'text-emerald-700';
}

export function ProfitabilitySection({
  data,
  canEdit,
}: {
  data: Profitability;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(!data.ratesSet);

  const rateByRole = new Map(data.rates.map((r) => [r.role, r.costRate]));

  function save(role: AppRole, value: number) {
    setError(null);
    startTransition(async () => {
      try {
        await setLaborRate(role, value);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not save rate');
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* Labour cost rates */}
      {canEdit && (
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
              Labour cost rates
              {pending && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
            </span>
            <span className="text-xs text-muted-foreground">
              {data.ratesSet ? (open ? 'Hide' : 'Edit') : 'Set rates to value time →'}
            </span>
          </button>
          {open && (
            <div className="grid grid-cols-2 gap-3 border-t border-border/70 p-4 sm:grid-cols-5">
              {RATE_ROLES.map(({ role, label }) => (
                <div key={role} className="space-y-1">
                  <label
                    htmlFor={`rate-${role}`}
                    className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                  >
                    {label} ₹/hr
                  </label>
                  <input
                    id={`rate-${role}`}
                    type="number"
                    min="0"
                    step="any"
                    defaultValue={rateByRole.get(role) ?? 0}
                    disabled={pending}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 0 && v !== (rateByRole.get(role) ?? 0))
                        save(role, v);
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

      {data.projects.length === 0 ? (
        <p className="rounded-xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
          No project revenue or logged effort yet.
        </p>
      ) : (
        <>
          {/* Per-project */}
          <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 text-left font-semibold">Project</th>
                  <th className="px-4 py-2 text-right font-semibold">Contract</th>
                  <th className="px-4 py-2 text-right font-semibold">Cost</th>
                  <th className="px-4 py-2 text-right font-semibold">Margin</th>
                  <th className="px-4 py-2 text-right font-semibold">Margin %</th>
                  <th className="px-4 py-2 text-right font-semibold">Util %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {data.projects.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2">
                      <p className="font-medium text-foreground">{p.name}</p>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono">{p.code}</span>
                        {p.customer ? ` · ${p.customer}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-foreground">
                      {formatINR(p.contract)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                      {formatINR(p.cost)}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-2 text-right font-medium tabular-nums',
                        marginClass(p.marginPct),
                      )}
                    >
                      {formatINR(p.margin)}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-2 text-right font-semibold tabular-nums',
                        marginClass(p.marginPct),
                      )}
                    >
                      {p.marginPct}%
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                      {p.hours > 0 ? `${p.utilizationPct}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-foreground/20 bg-accent/40 font-semibold">
                  <td className="px-4 py-2 text-foreground">Total</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatINR(data.totals.contract)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatINR(data.totals.cost)}
                  </td>
                  <td
                    className={cn(
                      'px-4 py-2 text-right tabular-nums',
                      marginClass(data.totals.marginPct),
                    )}
                  >
                    {formatINR(data.totals.margin)}
                  </td>
                  <td
                    className={cn(
                      'px-4 py-2 text-right tabular-nums',
                      marginClass(data.totals.marginPct),
                    )}
                  >
                    {data.totals.marginPct}%
                  </td>
                  <td className="px-4 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Per-customer */}
          {data.customers.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
              <h3 className="border-b border-border/70 px-4 py-2.5 text-sm font-semibold text-foreground">
                By customer
              </h3>
              <div className="divide-y divide-border/70">
                {data.customers.map((c) => (
                  <div
                    key={c.name}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                  >
                    <span className="min-w-0 truncate text-foreground">
                      {c.name}
                      <span className="ml-1 text-xs text-muted-foreground">
                        ({c.projects} project{c.projects === 1 ? '' : 's'})
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-3 tabular-nums">
                      <span className="text-muted-foreground">{formatINR(c.contract)}</span>
                      <span
                        className={cn('w-14 text-right font-semibold', marginClass(c.marginPct))}
                      >
                        {c.marginPct}%
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Contract = Σ milestone billing. Cost = labour (logged hours × role cost rate) + planned BOM
        materials. Margin = contract − cost. Set labour rates above to value time. Util % = billable
        ÷ logged hours. Materials need the BOM link (migration 0019); rates need 0021.
      </p>
    </div>
  );
}
