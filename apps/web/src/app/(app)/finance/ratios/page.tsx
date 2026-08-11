import { CardGrid } from '@/components/ui/card-grid';
import { requireRole } from '@/lib/auth';
import { currentFy, fyLabel, recentFys } from '@/lib/fy';
import { ADMIN_ROLES } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { type Ratio, type RatioTone, getFinancialRatios } from '@/server/queries/ratios';
import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'Financial Ratios — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

const TONE: Record<RatioTone, { text: string; dot: string; ring: string }> = {
  good: { text: 'text-emerald-700', dot: 'bg-emerald-500', ring: 'border-emerald-200' },
  ok: { text: 'text-amber-700', dot: 'bg-amber-500', ring: 'border-amber-200' },
  warn: { text: 'text-red-600', dot: 'bg-red-500', ring: 'border-red-200' },
  neutral: { text: 'text-foreground', dot: 'bg-muted-foreground/40', ring: 'border-border/70' },
};

function format(r: Ratio): string {
  if (r.value === null || Number.isNaN(r.value)) return '—';
  switch (r.unit) {
    case '%':
      return `${r.value}%`;
    case 'x':
      return `${r.value}×`;
    case 'days':
      return `${r.value} days`;
    case '₹':
      return formatINR(r.value);
    default:
      return String(r.value);
  }
}

export default async function FinancialRatiosPage({
  searchParams,
}: {
  searchParams: Promise<{ fy?: string }>;
}) {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const { fy: fyParam } = await searchParams;
  const fyOptions = recentFys(4);
  const fy = fyParam && fyOptions.includes(fyParam) ? fyParam : currentFy();
  const data = await getFinancialRatios(fy);

  return (
    <div className="space-y-6">
      <Link
        href="/finance"
        className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Back to Financial Reports
      </Link>

      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
          CEO cockpit
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Financial ratios & KPIs
        </h1>
        <p className="text-sm text-muted-foreground">
          {fyLabel(fy)} · liquidity · profitability · efficiency · leverage · generated{' '}
          {new Date(data.generatedAt).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
        </p>
      </div>

      {data.groups.map((group) => (
        <section key={group.title} className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">{group.title}</h2>
            <p className="text-xs text-muted-foreground">{group.note}</p>
          </div>
          <CardGrid cols={4}>
            {group.ratios.map((r) => {
              const tone = TONE[r.tone];
              return (
                <div
                  key={r.key}
                  className={cn(
                    'rounded-xl border bg-card p-4 shadow-card',
                    r.tone === 'neutral' ? 'border-border/70' : tone.ring,
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {r.label}
                    </p>
                    {r.tone !== 'neutral' && (
                      <span
                        className={cn('mt-1 size-2 shrink-0 rounded-full', tone.dot)}
                        aria-hidden
                      />
                    )}
                  </div>
                  <p className={cn('mt-1 text-2xl font-bold tabular-nums', tone.text)}>
                    {format(r)}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{r.formula}</p>
                  {r.hint && (
                    <p className="mt-0.5 text-[11px] text-muted-foreground/80">{r.hint}</p>
                  )}
                </div>
              );
            })}
          </CardGrid>
        </section>
      ))}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Ratios are derived from the live P&amp;L, balance sheet and working-capital figures (FYTD
        revenue/profit against point-in-time balances). Colour cues are indicative benchmarks, not
        advice. Leverage uses total liabilities as a proxy until formal debt is tracked.
      </p>
    </div>
  );
}
