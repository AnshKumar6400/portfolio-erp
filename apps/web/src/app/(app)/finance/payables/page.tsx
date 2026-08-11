import { CardGrid } from '@/components/ui/card-grid';
import { StatCard } from '@/components/ui/stat-card';
import { requireRole } from '@/lib/auth';
import { ADMIN_ROLES } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { type ApBucketKey, getPayables } from '@/server/queries/payables';
import { AlertTriangle, CalendarClock, ChevronLeft, TrendingUp, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'Payables & Cash-Out Planner — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

const BUCKET_TONE: Record<ApBucketKey, string> = {
  notDue: 'bg-emerald-500',
  d30: 'bg-amber-400',
  d60: 'bg-orange-500',
  d90: 'bg-red-500',
  d90plus: 'bg-red-700',
};

const BUCKET_BADGE: Record<ApBucketKey, string> = {
  notDue: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  d30: 'bg-amber-50 text-amber-700 border-amber-200',
  d60: 'bg-orange-50 text-orange-700 border-orange-200',
  d90: 'bg-red-50 text-red-700 border-red-200',
  d90plus: 'bg-red-100 text-red-800 border-red-300',
};

const BUCKET_LABEL: Record<ApBucketKey, string> = {
  notDue: 'Not yet due',
  d30: '1–30 days overdue',
  d60: '31–60 days overdue',
  d90: '61–90 days overdue',
  d90plus: '90+ days overdue',
};

export default async function PayablesPage() {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const r = await getPayables();
  const maxBucket = Math.max(...r.buckets.map((b) => b.amount), 1);
  const worklist = r.bills.slice(0, 30);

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
          Payables &amp; cash-out planner
        </h1>
        <p className="text-sm text-muted-foreground">
          Per-supplier ageing &amp; DPO · as of{' '}
          {new Date(r.generatedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
        </p>
      </div>

      <CardGrid cols={4}>
        <StatCard
          label="Total payables"
          value={formatINR(r.totalPayable)}
          icon={<Wallet />}
          hint={`${r.bills.length} open ${r.bills.length === 1 ? 'bill' : 'bills'}`}
        />
        <StatCard
          label="Overdue"
          value={formatINR(r.overdueValue)}
          icon={<AlertTriangle />}
          hint={`${r.overdueCount} ${r.overdueCount === 1 ? 'bill' : 'bills'} past due`}
          className={r.overdueValue > 0 ? 'border-red-200' : undefined}
        />
        <StatCard
          label="Due in 7 days"
          value={formatINR(r.dueNext7)}
          icon={<CalendarClock />}
          hint={`${formatINR(r.dueNext30)} due within 30 days`}
        />
        <StatCard
          label="DPO"
          value={`${r.dpo} days`}
          icon={<TrendingUp />}
          hint="Days payable outstanding"
        />
      </CardGrid>

      {/* Ageing strip */}
      <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
        <h3 className="mb-3 text-sm font-semibold text-foreground">Ageing profile</h3>
        <div className="space-y-2">
          {r.buckets.map((b) => (
            <div key={b.key} className="flex items-center gap-3">
              <span className="w-36 shrink-0 text-xs text-muted-foreground">{b.label}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn('h-full rounded-full', BUCKET_TONE[b.key])}
                  style={{
                    width: `${Math.max((b.amount / maxBucket) * 100, b.amount > 0 ? 3 : 0)}%`,
                  }}
                />
              </div>
              <span className="w-28 shrink-0 text-right text-xs font-medium tabular-nums text-foreground">
                {formatINR(b.amount)}
              </span>
              <span className="w-6 shrink-0 text-right text-[11px] text-muted-foreground">
                {b.count}
              </span>
            </div>
          ))}
        </div>
      </div>

      {r.suppliers.length === 0 ? (
        <p className="rounded-xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
          No open payables — every bill is settled. 🎉
        </p>
      ) : (
        <>
          {/* By supplier */}
          <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
            <div className="border-b border-border/70 px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground">By supplier</h3>
            </div>
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 text-left font-semibold">Supplier</th>
                  <th className="px-4 py-2 text-right font-semibold">Not due</th>
                  <th className="px-4 py-2 text-right font-semibold">Overdue</th>
                  <th className="px-4 py-2 text-right font-semibold">Outstanding</th>
                  <th className="px-4 py-2 text-right font-semibold">Most overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {r.suppliers.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2">
                      <span className="font-medium text-foreground">{s.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {s.billCount} open {s.billCount === 1 ? 'bill' : 'bills'}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                      {s.notDue > 0 ? formatINR(s.notDue) : '—'}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-2 text-right tabular-nums',
                        s.overdue > 0 ? 'font-medium text-red-600' : 'text-muted-foreground',
                      )}
                    >
                      {s.overdue > 0 ? formatINR(s.overdue) : '—'}
                    </td>
                    <td className="px-4 py-2 text-right font-semibold tabular-nums text-foreground">
                      {formatINR(s.outstanding)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                      {s.mostOverdueDays > 0 ? `${s.mostOverdueDays}d` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Payment worklist */}
          <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground">Payment worklist</h3>
              <span className="text-xs text-muted-foreground">
                Oldest/most-urgent first · top 30
              </span>
            </div>
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 text-left font-semibold">Bill</th>
                  <th className="px-4 py-2 text-left font-semibold">Supplier</th>
                  <th className="px-4 py-2 text-right font-semibold">Outstanding</th>
                  <th className="px-4 py-2 text-right font-semibold">Due</th>
                  <th className="px-4 py-2 text-right font-semibold">Bucket</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {worklist.map((bill) => (
                  <tr key={bill.id}>
                    <td className="whitespace-nowrap px-4 py-2">
                      <Link
                        href={`/vendor-bills/${bill.id}`}
                        className="font-medium text-emerald-700 hover:underline"
                      >
                        {bill.billNumber}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        due{' '}
                        {new Date(bill.dueDate).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: '2-digit',
                        })}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-foreground">{bill.supplierName}</td>
                    <td className="px-4 py-2 text-right font-medium tabular-nums text-foreground">
                      {formatINR(bill.outstanding)}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-2 text-right tabular-nums',
                        bill.daysToDue >= 0 ? 'text-muted-foreground' : 'font-medium text-red-600',
                      )}
                    >
                      {bill.daysToDue >= 0
                        ? `in ${bill.daysToDue}d`
                        : `${bill.overdueDays}d overdue`}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium',
                          BUCKET_BADGE[bill.bucket],
                        )}
                      >
                        {BUCKET_LABEL[bill.bucket]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Payables use the bill total net of payments recorded; ageing runs from each bill's due date.
        Paid and cancelled bills are excluded. Schedule payments soonest-due first and watch overdue
        balances to protect supplier relationships.
      </p>
    </div>
  );
}
