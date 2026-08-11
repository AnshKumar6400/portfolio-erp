import { CardGrid } from '@/components/ui/card-grid';
import { StatCard } from '@/components/ui/stat-card';
import { requireRole } from '@/lib/auth';
import { currentFy, fyLabel, recentFys } from '@/lib/fy';
import { ADMIN_ROLES } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import {
  type GeneralLedger,
  type LedgerKind,
  getGeneralLedger,
} from '@/server/queries/general-ledger';
import {
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUpCircle,
  BookOpen,
  ChevronLeft,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'General Ledger — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

const KIND_BADGE: Record<LedgerKind, string> = {
  invoice: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200',
  receipt: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200',
  bill: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200',
  payment: 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-200',
  expense: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200',
};

const KIND_LABEL: Record<LedgerKind, string> = {
  invoice: 'Invoice',
  receipt: 'Receipt',
  bill: 'Bill',
  payment: 'Payment',
  expense: 'Expense',
};

const FILTERS: ReadonlyArray<{ key: LedgerKind | null; label: string }> = [
  { key: null, label: 'All' },
  { key: 'invoice', label: 'Invoices' },
  { key: 'receipt', label: 'Receipts' },
  { key: 'bill', label: 'Bills' },
  { key: 'payment', label: 'Payments' },
  { key: 'expense', label: 'Expenses' },
];

function chipHref(fy: string, kind: LedgerKind | null): string {
  return kind ? `/finance/ledger?fy=${fy}&kind=${kind}` : `/finance/ledger?fy=${fy}`;
}

function chipCount(ledger: GeneralLedger, kind: LedgerKind | null): number {
  if (!kind) return ledger.summary.entryCount;
  return ledger.summary.byKind[kind].count;
}

export default async function LedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ fy?: string; kind?: string }>;
}) {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const { fy: fyParam, kind: kindParam } = await searchParams;
  const fyOptions = recentFys(4);
  const fy = fyParam && fyOptions.includes(fyParam) ? fyParam : currentFy();
  const ledger = await getGeneralLedger(fy, kindParam);
  const activeKind = ledger.kind;

  const moneyIn = ledger.summary.moneyIn;
  const moneyOut = ledger.summary.moneyOut;
  const netCash = ledger.summary.netCash;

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
        <h1 className="text-2xl font-bold tracking-tight text-foreground">General ledger</h1>
        <p className="text-sm text-muted-foreground">
          Day book · all transactions · {fyLabel(fy)} · as of{' '}
          {new Date(ledger.generatedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
        </p>
      </div>

      <CardGrid cols={4}>
        <StatCard
          label="Money in"
          value={formatINR(moneyIn)}
          icon={<ArrowDownCircle />}
          className="text-emerald-700"
          hint="Customer receipts"
        />
        <StatCard
          label="Money out"
          value={formatINR(moneyOut)}
          icon={<ArrowUpCircle />}
          className="text-red-700"
          hint="Vendor payments + expenses"
        />
        <StatCard
          label="Net cash"
          value={formatINR(netCash)}
          icon={<ArrowLeftRight />}
          hint={netCash >= 0 ? 'Inflow over outflow' : 'Outflow over inflow'}
        />
        <StatCard
          label="Entries"
          value={ledger.summary.entryCount.toLocaleString('en-IN')}
          icon={<BookOpen />}
          hint="Journal lines this FY"
        />
      </CardGrid>

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((filter) => {
          const isActive = filter.key === activeKind;
          return (
            <Link
              key={filter.key ?? 'all'}
              href={chipHref(fy, filter.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                isActive
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'border border-border/70 bg-card text-muted-foreground hover:text-foreground hover:border-border',
              )}
            >
              {filter.label}
              <span
                className={cn(
                  'tabular-nums',
                  isActive ? 'text-emerald-50' : 'text-muted-foreground/70',
                )}
              >
                {chipCount(ledger, filter.key).toLocaleString('en-IN')}
              </span>
            </Link>
          );
        })}
      </div>

      {ledger.entries.length === 0 ? (
        <p className="rounded-xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
          No transactions recorded for {fyLabel(fy)}
          {activeKind ? ` under ${KIND_LABEL[activeKind].toLowerCase()}s` : ''} yet — raise
          invoices, record bills and post payments to populate the day book.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-left font-semibold">Date</th>
                <th className="px-4 py-2 text-left font-semibold">Type</th>
                <th className="px-4 py-2 text-left font-semibold">Reference</th>
                <th className="px-4 py-2 text-left font-semibold">Party</th>
                <th className="px-4 py-2 text-right font-semibold">In</th>
                <th className="px-4 py-2 text-right font-semibold">Out</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {ledger.entries.map((entry) => (
                <tr key={`${entry.kind}-${entry.id}`} className="hover:bg-accent/40">
                  <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">
                    {new Date(entry.date).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: '2-digit',
                    })}
                  </td>
                  <td className="px-4 py-2">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
                        KIND_BADGE[entry.kind],
                      )}
                    >
                      {KIND_LABEL[entry.kind]}
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    {entry.href ? (
                      <Link
                        href={entry.href}
                        className="font-medium text-emerald-700 hover:underline"
                      >
                        {entry.ref}
                      </Link>
                    ) : (
                      <span className="text-foreground">{entry.ref}</span>
                    )}
                    {entry.accrual && (
                      <span className="ml-1 text-xs text-muted-foreground">· accrual</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-foreground">{entry.party}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-emerald-700">
                    {entry.inflow > 0 ? formatINR(entry.inflow) : '—'}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-red-700">
                    {entry.outflow > 0 ? formatINR(entry.outflow) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {ledger.truncated && (
        <p className="text-xs text-muted-foreground">
          Showing most recent {ledger.shown.toLocaleString('en-IN')} of{' '}
          {ledger.summary.entryCount.toLocaleString('en-IN')} entries — narrow by type or fiscal
          year.
        </p>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        A chronological day book across the sales, purchase, cash and expense ledgers — invoices and
        bills are shown on an accrual basis (not cash), receipts and payments are actual cash
        movements. This is a transaction journal, not a posted double-entry general ledger with
        running account balances.
      </p>
    </div>
  );
}
