import { CardGrid } from '@/components/ui/card-grid';
import { StatCard } from '@/components/ui/stat-card';
import { requireRole } from '@/lib/auth';
import { ACCOUNT_TYPE_LABEL, ACCOUNT_TYPE_ORDER, type AccountType } from '@/lib/chart-of-accounts';
import { currentFy, fyLabel, recentFys } from '@/lib/fy';
import { ADMIN_ROLES, isAdmin } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { getPostedLedger } from '@/server/queries/ledger-accounts';
import {
  CheckCircle2,
  ChevronLeft,
  Landmark,
  Scale,
  TrendingUp,
  TriangleAlert,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Fragment } from 'react';
import { JournalForm } from './_components/journal-form';

export const metadata: Metadata = { title: 'General Ledger — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

export default async function GeneralLedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ fy?: string }>;
}) {
  const session = await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));
  const canPost = isAdmin(session.user.role);

  const { fy: fyParam } = await searchParams;
  const fyOptions = recentFys(4);
  const fy = fyParam && fyOptions.includes(fyParam) ? fyParam : currentFy();
  const gl = await getPostedLedger(fy);
  const tb = gl.trialBalance;

  const netIncome = gl.totalsByType.income - gl.totalsByType.expense;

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
          <h1 className="text-2xl font-bold tracking-tight text-foreground">General ledger</h1>
          <p className="text-sm text-muted-foreground">
            {fyLabel(fy)} · double-entry · posted from {gl.entryCount.toLocaleString('en-IN')}{' '}
            entries · {gl.postingCount.toLocaleString('en-IN')} postings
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
          {tb.balanced
            ? 'Trial balance ties'
            : `Off by ${formatINR(Math.abs(tb.totalDebit - tb.totalCredit))}`}
        </span>
      </div>

      <CardGrid cols={4}>
        <StatCard
          label="Total assets"
          value={formatINR(gl.totalsByType.asset)}
          icon={<Landmark />}
          hint="Debit-side balances"
        />
        <StatCard
          label="Liabilities"
          value={formatINR(gl.totalsByType.liability)}
          icon={<Scale />}
          hint="Credit-side balances"
        />
        <StatCard
          label="Equity"
          value={formatINR(gl.totalsByType.equity)}
          icon={<Scale />}
          hint="Capital, reserves & opening"
        />
        <StatCard
          label="Net income (P&L)"
          value={formatINR(netIncome)}
          icon={<TrendingUp />}
          hint="Income − expenses this FY"
          trend={{
            value: netIncome >= 0 ? 'profit' : 'loss',
            direction: netIncome >= 0 ? 'up' : 'down',
          }}
        />
      </CardGrid>

      {canPost && <JournalForm />}

      {/* Posted trial balance */}
      <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
        <div className="border-b border-border/70 px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">
            Trial balance &amp; chart of accounts
          </h3>
        </div>
        <table className="w-full min-w-[620px] text-sm">
          <thead>
            <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-4 py-2 text-left font-semibold">Account</th>
              <th className="px-4 py-2 text-right font-semibold">Debit</th>
              <th className="px-4 py-2 text-right font-semibold">Credit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {ACCOUNT_TYPE_ORDER.map((type) => {
              const rows = tb.rows.filter((r) => r.type === type);
              if (rows.length === 0) return null;
              return (
                <Fragment key={type}>
                  <tr className="bg-accent/40">
                    <td
                      colSpan={3}
                      className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                    >
                      {ACCOUNT_TYPE_LABEL[type as AccountType]}
                    </td>
                  </tr>
                  {rows.map((r) => (
                    <tr key={r.code} className="hover:bg-accent/30">
                      <td className="px-4 py-2">
                        <Link
                          href={`/finance/gl/${r.code}?fy=${fy}`}
                          className="inline-flex items-center gap-2 hover:underline"
                        >
                          <span className="font-mono text-xs text-muted-foreground">{r.code}</span>
                          <span className="text-foreground">{r.name}</span>
                        </Link>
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
        A real double-entry ledger: every subledger document (invoices, receipts, vendor bills,
        payments, expenses, fixed assets, opening balances) is posted as balanced debits and credits
        by a deterministic posting-rules engine, alongside any manual journals. Account balances
        roll up from actual postings, so the trial balance ties without a plug. Purchases are
        expensed directly (inventory is valued in the stock module) and fixed assets are brought on
        against opening equity. Click any account for its ledger. Confirm with your CA before
        filing.
      </p>
    </div>
  );
}
