import { CardGrid } from '@/components/ui/card-grid';
import { StatCard } from '@/components/ui/stat-card';
import { requireRole } from '@/lib/auth';
import { currentFy, fyLabel, recentFys } from '@/lib/fy';
import { ADMIN_ROLES } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { getTdsSummary } from '@/server/queries/tds';
import { ChevronLeft, Clock, Landmark, Layers, Receipt } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'TDS Tracking — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

export default async function TdsTrackingPage({
  searchParams,
}: {
  searchParams: Promise<{ fy?: string }>;
}) {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const { fy: fyParam } = await searchParams;
  const fyOptions = recentFys(4);
  const fy = fyParam && fyOptions.includes(fyParam) ? fyParam : currentFy();
  const t = await getTdsSummary(fy);

  const totalBase = t.sections.reduce((sum, s) => sum + s.base, 0);
  const hasActivity = t.totalTds > 0;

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
        <h1 className="text-2xl font-bold tracking-tight text-foreground">TDS tracking</h1>
        <p className="text-sm text-muted-foreground">
          {fyLabel(fy)} · tax deducted at source · as of{' '}
          {new Date(t.generatedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
        </p>
      </div>

      {/* Headline stats */}
      <CardGrid cols={4}>
        <StatCard
          label="Total TDS deducted"
          value={formatINR(t.totalTds)}
          icon={<Receipt />}
          hint={`On ${formatINR(totalBase)} of payments`}
        />
        <StatCard
          label="This month's deposit due"
          value={formatINR(t.currentMonthDue)}
          icon={<Clock />}
          hint="Deposit by the 7th"
        />
        <StatCard
          label="Deductions"
          value={t.deductionCount.toLocaleString('en-IN')}
          icon={<Landmark />}
          hint={`${t.sectionsUsed} section${t.sectionsUsed === 1 ? '' : 's'}`}
        />
        <StatCard
          label="Sections in use"
          value={t.sectionsUsed.toLocaleString('en-IN')}
          icon={<Layers />}
          hint="Active TDS sections this FY"
        />
      </CardGrid>

      {!hasActivity && (
        <p className="rounded-xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
          No TDS deducted in {fyLabel(fy)} yet — TDS is captured when recording vendor payments
          under sections 194C/J/Q/I/H/O.
        </p>
      )}

      {/* By section */}
      {t.sections.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
          <div className="border-b border-border/70 px-4 py-3">
            <h3 className="text-sm font-semibold text-foreground">By section</h3>
          </div>
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-left font-semibold">Section</th>
                <th className="px-4 py-2 text-right font-semibold">Base amount</th>
                <th className="px-4 py-2 text-right font-semibold">TDS</th>
                <th className="px-4 py-2 text-right font-semibold">Count</th>
                <th className="px-4 py-2 text-right font-semibold">Eff. rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {t.sections.map((s) => (
                <tr key={s.code}>
                  <td className="px-4 py-2">
                    <span className="font-medium text-foreground">{s.label}</span>
                    <span className="block text-xs text-muted-foreground">{s.description}</span>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                    {formatINR(s.base)}
                  </td>
                  <td className="px-4 py-2 text-right font-medium tabular-nums text-foreground">
                    {formatINR(s.tds)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                    {s.count}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-foreground">{`${s.rate}%`}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-foreground/20 bg-accent/40 font-semibold">
                <td className="px-4 py-2.5 text-foreground">All sections</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                  {formatINR(totalBase)}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                  {formatINR(t.totalTds)}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                  {t.deductionCount}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">—</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Monthly TDS */}
      <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
        <div className="border-b border-border/70 px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">Monthly TDS</h3>
        </div>
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-4 py-2 text-left font-semibold">Month</th>
              <th className="px-4 py-2 text-right font-semibold">TDS</th>
              <th className="px-4 py-2 text-right font-semibold">Deductions</th>
              <th className="px-4 py-2 text-right font-semibold">Deposit by</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {t.months.map((mo) => (
              <tr key={mo.key} className={cn(mo.tds === 0 && 'opacity-45')}>
                <td className="px-4 py-2 text-foreground">{mo.label}</td>
                <td className="px-4 py-2 text-right tabular-nums text-foreground">
                  {mo.tds > 0 ? formatINR(mo.tds) : '—'}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                  {mo.count > 0 ? mo.count : '—'}
                </td>
                <td className="px-4 py-2 text-right">
                  <span
                    className={cn(
                      'tabular-nums text-muted-foreground',
                      mo.isCurrentMonth &&
                        'rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700',
                    )}
                  >
                    {mo.depositBy}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* By deductee */}
      {t.deductees.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
          <div className="border-b border-border/70 px-4 py-3">
            <h3 className="text-sm font-semibold text-foreground">By deductee</h3>
          </div>
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-left font-semibold">Deductee</th>
                <th className="px-4 py-2 text-right font-semibold">Base</th>
                <th className="px-4 py-2 text-right font-semibold">TDS</th>
                <th className="px-4 py-2 text-right font-semibold">Count</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {t.deductees.map((d, i) => (
                <tr key={`${d.name}-${i}`}>
                  <td className="px-4 py-2 text-foreground">{d.name}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                    {formatINR(d.base)}
                  </td>
                  <td className="px-4 py-2 text-right font-medium tabular-nums text-foreground">
                    {formatINR(d.tds)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                    {d.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Recent deductions */}
      {t.recent.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
          <div className="border-b border-border/70 px-4 py-3">
            <h3 className="text-sm font-semibold text-foreground">Recent deductions</h3>
          </div>
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-left font-semibold">Date</th>
                <th className="px-4 py-2 text-left font-semibold">Deductee</th>
                <th className="px-4 py-2 text-left font-semibold">Section</th>
                <th className="px-4 py-2 text-right font-semibold">Rate</th>
                <th className="px-4 py-2 text-right font-semibold">Gross</th>
                <th className="px-4 py-2 text-right font-semibold">TDS</th>
                <th className="px-4 py-2 text-left font-semibold">Ref</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {t.recent.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2 tabular-nums text-muted-foreground">
                    {new Date(r.date).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                  </td>
                  <td className="px-4 py-2 text-foreground">{r.party}</td>
                  <td className="px-4 py-2">
                    <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                      {r.section}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{`${r.rate}%`}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                    {formatINR(r.gross)}
                  </td>
                  <td className="px-4 py-2 text-right font-medium tabular-nums text-foreground">
                    {formatINR(r.tds)}
                  </td>
                  <td className="px-4 py-2 text-muted-foreground">{r.ref ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        TDS is deducted when recording vendor payments under the listed sections. Deposit the
        deducted tax by the 7th of the following month (by 30 April for deductions made in March)
        and file Form 26Q quarterly. Figures are indicative — confirm sections, rates and thresholds
        with your CA.
      </p>
    </div>
  );
}
