import { CardGrid } from '@/components/ui/card-grid';
import { StatCard } from '@/components/ui/stat-card';
import { requireRole } from '@/lib/auth';
import { ACCOUNT_TYPE_LABEL } from '@/lib/chart-of-accounts';
import { currentFy, fyLabel, recentFys } from '@/lib/fy';
import { ADMIN_ROLES } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { getAccountLedger } from '@/server/queries/ledger-accounts';
import { ChevronLeft, Scale, TrendingDown, TrendingUp } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'Account Ledger — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

const SOURCE_BADGE: Record<string, string> = {
  invoice: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200',
  receipt: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200',
  bill: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200',
  payment: 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-200',
  expense: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200',
  depreciation: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200',
  opening: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200',
  manual: 'bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-200',
};

export default async function AccountLedgerPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ fy?: string }>;
}) {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const { code } = await params;
  const { fy: fyParam } = await searchParams;
  const fyOptions = recentFys(4);
  const fy = fyParam && fyOptions.includes(fyParam) ? fyParam : currentFy();

  const ledger = await getAccountLedger(fy, code);
  if (!ledger) notFound();

  const { account } = ledger;

  return (
    <div className="space-y-6">
      <Link
        href={`/finance/gl?fy=${fy}`}
        className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Back to General Ledger
      </Link>

      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
          {ACCOUNT_TYPE_LABEL[account.type]} · {account.group}
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          <span className="font-mono text-lg text-muted-foreground">{account.code}</span>{' '}
          {account.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          {fyLabel(fy)} · {ledger.openingNote}
        </p>
      </div>

      <CardGrid cols={3}>
        <StatCard label="Total debits" value={formatINR(ledger.totalDebit)} icon={<TrendingUp />} />
        <StatCard
          label="Total credits"
          value={formatINR(ledger.totalCredit)}
          icon={<TrendingDown />}
        />
        <StatCard
          label="Closing balance"
          value={formatINR(Math.abs(ledger.closing))}
          icon={<Scale />}
          hint={`${ledger.closing >= 0 ? account.normalSide : account.normalSide === 'debit' ? 'credit' : 'debit'} balance`}
        />
      </CardGrid>

      {ledger.postings.length === 0 ? (
        <p className="rounded-xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
          No postings to this account in {fyLabel(fy)}.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-left font-semibold">Date</th>
                <th className="px-4 py-2 text-left font-semibold">Source</th>
                <th className="px-4 py-2 text-left font-semibold">Narration</th>
                <th className="px-4 py-2 text-right font-semibold">Debit</th>
                <th className="px-4 py-2 text-right font-semibold">Credit</th>
                <th className="px-4 py-2 text-right font-semibold">Running</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {ledger.postings.map((p, i) => (
                <tr key={`${p.source}-${p.date}-${i}`} className="hover:bg-accent/30">
                  <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">
                    {new Date(p.date).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: '2-digit',
                    })}
                  </td>
                  <td className="px-4 py-2">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize',
                        SOURCE_BADGE[p.source] ?? SOURCE_BADGE.manual,
                      )}
                    >
                      {p.source}
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    {p.href ? (
                      <Link href={p.href} className="text-emerald-700 hover:underline">
                        {p.narration}
                      </Link>
                    ) : (
                      <span className="text-foreground">{p.narration}</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-foreground">
                    {p.debit > 0 ? formatINR(p.debit) : ''}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-foreground">
                    {p.credit > 0 ? formatINR(p.credit) : ''}
                  </td>
                  <td className="px-4 py-2 text-right font-medium tabular-nums text-foreground">
                    {formatINR(Math.abs(p.running))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {ledger.truncated && (
        <p className="text-xs text-muted-foreground">
          Showing the most recent {ledger.shown.toLocaleString('en-IN')} postings.
        </p>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Postings are generated from the subledgers and any manual journals by the posting-rules
        engine. The running balance is computed chronologically and shown newest first.
      </p>
    </div>
  );
}
