import { CardGrid } from '@/components/ui/card-grid';
import { StatCard } from '@/components/ui/stat-card';
import { requireRole } from '@/lib/auth';
import { ADMIN_ROLES } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { type ArBucketKey, getReceivables } from '@/server/queries/receivables';
import { AlertTriangle, ChevronLeft, Clock, TrendingUp, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'Receivables & Collections — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

const BUCKET_TONE: Record<ArBucketKey, string> = {
  current: 'bg-emerald-500',
  d30: 'bg-amber-400',
  d60: 'bg-orange-500',
  d90: 'bg-red-500',
  d90plus: 'bg-red-700',
};

const BUCKET_BADGE: Record<ArBucketKey, string> = {
  current: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  d30: 'bg-amber-50 text-amber-700 border-amber-200',
  d60: 'bg-orange-50 text-orange-700 border-orange-200',
  d90: 'bg-red-50 text-red-700 border-red-200',
  d90plus: 'bg-red-100 text-red-800 border-red-300',
};

export default async function ReceivablesPage() {
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const r = await getReceivables();
  const maxBucket = Math.max(...r.buckets.map((b) => b.amount), 1);
  const worklist = r.invoices.slice(0, 30);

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
          Receivables &amp; collections
        </h1>
        <p className="text-sm text-muted-foreground">
          Per-customer ageing &amp; DSO · as of{' '}
          {new Date(r.generatedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
        </p>
      </div>

      <CardGrid cols={4}>
        <StatCard
          label="Total receivables"
          value={formatINR(r.totalOutstanding)}
          icon={<Wallet />}
          hint={`${r.invoices.length} open invoices`}
        />
        <StatCard
          label="Overdue (30+ days)"
          value={formatINR(r.overdueValue)}
          icon={<AlertTriangle />}
          hint={`${r.overdueCount} invoices past due`}
        />
        <StatCard
          label="DSO"
          value={`${r.dso} days`}
          icon={<TrendingUp />}
          hint="Days sales outstanding (trailing 365d)"
        />
        <StatCard
          label="Weighted avg age"
          value={`${r.weightedAvgDays} days`}
          icon={<Clock />}
          hint="₹-weighted across open invoices"
        />
      </CardGrid>

      {/* Ageing strip */}
      <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
        <h3 className="mb-3 text-sm font-semibold text-foreground">Ageing profile</h3>
        <div className="space-y-2">
          {r.buckets.map((b) => (
            <div key={b.key} className="flex items-center gap-3">
              <span className="w-24 shrink-0 text-xs text-muted-foreground">{b.label}</span>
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

      {r.customers.length === 0 ? (
        <p className="rounded-xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
          No open receivables — every submitted invoice is fully collected. 🎉
        </p>
      ) : (
        <>
          {/* By customer */}
          <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
            <div className="border-b border-border/70 px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground">By customer</h3>
            </div>
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 text-left font-semibold">Customer</th>
                  <th className="px-4 py-2 text-right font-semibold">Current</th>
                  <th className="px-4 py-2 text-right font-semibold">Overdue</th>
                  <th className="px-4 py-2 text-right font-semibold">Outstanding</th>
                  <th className="px-4 py-2 text-right font-semibold">Oldest</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {r.customers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2">
                      <span className="font-medium text-foreground">{c.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {c.invoiceCount} open {c.invoiceCount === 1 ? 'invoice' : 'invoices'}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                      {c.current > 0 ? formatINR(c.current) : '—'}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-2 text-right tabular-nums',
                        c.overdue > 0 ? 'font-medium text-red-600' : 'text-muted-foreground',
                      )}
                    >
                      {c.overdue > 0 ? formatINR(c.overdue) : '—'}
                    </td>
                    <td className="px-4 py-2 text-right font-semibold tabular-nums text-foreground">
                      {formatINR(c.outstanding)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                      {c.oldestDays}d
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Collections worklist */}
          <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground">Collections worklist</h3>
              <span className="text-xs text-muted-foreground">Oldest first · top 30</span>
            </div>
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 text-left font-semibold">Invoice</th>
                  <th className="px-4 py-2 text-left font-semibold">Customer</th>
                  <th className="px-4 py-2 text-right font-semibold">Outstanding</th>
                  <th className="px-4 py-2 text-right font-semibold">Age</th>
                  <th className="px-4 py-2 text-right font-semibold">Bucket</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {worklist.map((inv) => (
                  <tr key={inv.id}>
                    <td className="whitespace-nowrap px-4 py-2">
                      <Link
                        href={`/sales/invoices/${inv.id}`}
                        className="font-medium text-emerald-700 hover:underline"
                      >
                        {inv.docNumber}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {new Date(inv.docDate).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: '2-digit',
                        })}
                        {inv.paid > 0 && ` · part-paid ${formatINR(inv.paid)}`}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-foreground">{inv.customerName}</td>
                    <td className="px-4 py-2 text-right font-medium tabular-nums text-foreground">
                      {formatINR(inv.outstanding)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                      {inv.ageDays}d
                    </td>
                    <td className="px-4 py-2 text-right">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium',
                          BUCKET_BADGE[inv.bucket],
                        )}
                      >
                        {BUCKET_LABEL[inv.bucket]}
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
        Receivables use the GST-inclusive invoice total net of payments received; invoice-tagged
        payments settle their invoice first, the rest apply FIFO to each customer's oldest open
        invoices. Sales documents carry no stored net terms, so age runs from the invoice date and
        "overdue" means aged beyond 30 days.
      </p>
    </div>
  );
}

const BUCKET_LABEL: Record<ArBucketKey, string> = {
  current: '0–30 days',
  d30: '31–60 days',
  d60: '61–90 days',
  d90: '91–120 days',
  d90plus: '120+ days',
};
