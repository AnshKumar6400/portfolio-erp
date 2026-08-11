import { requireRole } from '@/lib/auth';
import { currentFy, fyLabel, recentFys } from '@/lib/fy';
import { ADMIN_ROLES } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { type TbGroup, getTrialBalance } from '@/server/queries/trial-balance';
import { CheckCircle2, ChevronLeft, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Fragment } from 'react';

export const metadata: Metadata = { title: 'Trial Balance — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

const GROUP_ORDER: TbGroup[] = ['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses'];

export default async function TrialBalancePage({
  searchParams,
}: {
  searchParams: Promise<{ fy?: string }>;
}) {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const { fy: fyParam } = await searchParams;
  const fyOptions = recentFys(4);
  const fy = fyParam && fyOptions.includes(fyParam) ? fyParam : currentFy();
  const tb = await getTrialBalance(fy);

  return (
    <div className="space-y-6">
      <Link
        href="/finance"
        className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Back to Financial Reports
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
            CEO cockpit
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Trial balance</h1>
          <p className="text-sm text-muted-foreground">
            {fyLabel(fy)} · derived · as of{' '}
            {new Date(tb.generatedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
          </p>
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
            tb.balanced
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-red-200 bg-red-50 text-red-700',
          )}
        >
          {tb.balanced ? (
            <CheckCircle2 className="size-3.5" />
          ) : (
            <TriangleAlert className="size-3.5" />
          )}
          {tb.balanced ? 'Balanced' : `Off by ${formatINR(Math.abs(tb.difference))}`}
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-4 py-2 text-left font-semibold">Account</th>
              <th className="px-4 py-2 text-right font-semibold">Debit</th>
              <th className="px-4 py-2 text-right font-semibold">Credit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {GROUP_ORDER.map((group) => {
              const groupRows = tb.rows.filter((r) => r.group === group);
              if (groupRows.length === 0) return null;
              return (
                <Fragment key={group}>
                  <tr className="bg-accent/40">
                    <td
                      colSpan={3}
                      className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                    >
                      {group}
                    </td>
                  </tr>
                  {groupRows.map((r) => (
                    <tr key={`${group}-${r.account}`}>
                      <td className="px-4 py-2">
                        <span className="text-foreground">{r.account}</span>
                        {r.note && (
                          <span className="block text-[11px] text-muted-foreground">{r.note}</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-foreground">
                        {r.debit > 0 ? formatINR(r.debit) : ''}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-foreground">
                        {r.credit > 0 ? formatINR(r.credit) : ''}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-foreground/20 bg-accent/40 font-semibold">
              <td className="px-4 py-2.5 text-foreground">Total</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                {formatINR(tb.totalDebit)}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                {formatINR(tb.totalCredit)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        This is a <span className="font-medium">derived</span> trial balance — assembled from the
        live P&amp;L, balance sheet and fixed-asset figures, with equity as the balancing figure —
        not a statutory TB from a posted general ledger. It ties debits to credits by construction
        and gives an at-a-glance integrity check. For a true double-entry trial balance built from
        actual postings, see the{' '}
        <Link href="/finance/gl" className="font-medium text-emerald-700 hover:underline">
          posted general ledger
        </Link>
        . Confirm with your CA before relying on it for filing.
      </p>
    </div>
  );
}
