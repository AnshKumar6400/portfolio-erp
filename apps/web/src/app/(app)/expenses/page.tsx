import { PageHeader } from '@/components/ui';
import { CardGrid } from '@/components/ui/card-grid';
import { StatCard } from '@/components/ui/stat-card';
import { appProject } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { currentFy, fyLabel } from '@/lib/fy';
import { MANAGER_ROLES, isManagerOrAbove } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { getExpenseInsights, listExpenses } from '@/server/queries/expenses';
import { eq } from 'drizzle-orm';
import { FileCheck2, HandCoins, Hourglass, ReceiptIndianRupee } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ExpenseActions } from './_components/expense-actions';
import { ExpenseForm } from './_components/expense-form';

export const metadata: Metadata = { title: 'Expenses — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

const STATUS_STYLE: Record<string, string> = {
  draft: 'bg-muted text-muted-foreground',
  submitted: 'bg-amber-50 text-amber-700 border border-amber-200',
  approved: 'bg-blue-50 text-blue-700 border border-blue-200',
  rejected: 'bg-red-50 text-red-700 border border-red-200',
  reimbursed: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
};
const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  reimbursed: 'Reimbursed',
};

export default async function ExpensesPage() {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const isFinance = isManagerOrAbove(session.user.role);
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');
  const fy = currentFy();

  const [projects, expenses, insights] = await Promise.all([
    db
      .select({ id: appProject.id, code: appProject.code, name: appProject.name })
      .from(appProject)
      .where(eq(appProject.orgId, orgId))
      .orderBy(appProject.code)
      .catch(() => []),
    listExpenses(isFinance ? {} : { userId: session.user.id }),
    isFinance ? getExpenseInsights(fy) : null,
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance"
        title="Expenses & reimbursements"
        description={
          isFinance
            ? `Employee reimbursements and petty-cash hand bills · ${fyLabel(fy)}`
            : 'Submit your expenses with a receipt and track reimbursement.'
        }
      />

      {/* Insights (finance) */}
      {insights && (
        <>
          <CardGrid cols={4}>
            <StatCard
              label="Total spend (FYTD)"
              value={formatINR(insights.totalSpend)}
              icon={<ReceiptIndianRupee />}
              hint={`${insights.count} expenses`}
            />
            <StatCard
              label="Pending approval"
              value={formatINR(insights.pendingApproval.amount)}
              icon={<Hourglass />}
              hint={`${insights.pendingApproval.count} awaiting review`}
            />
            <StatCard
              label="Pending reimbursement"
              value={formatINR(insights.pendingReimbursement.amount)}
              icon={<HandCoins />}
              hint={`${insights.pendingReimbursement.count} approved, unpaid`}
            />
            <StatCard
              label="Claimable GST input credit"
              value={formatINR(insights.itcClaimable)}
              icon={<FileCheck2 />}
              hint={
                insights.itcBlocked > 0
                  ? `${formatINR(insights.itcBlocked)} blocked / no credit`
                  : 'On valid tax invoices'
              }
            />
          </CardGrid>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <MiniBars
              title="By category"
              items={insights.byCategory.map((c) => ({ name: c.label, value: c.amount }))}
            />
            <MiniBars
              title="By employee"
              items={insights.byEmployee.map((c) => ({ name: c.name, value: c.amount }))}
            />
            <MiniBars
              title="By project"
              items={insights.byProject.map((c) => ({ name: c.name, value: c.amount }))}
            />
          </div>
        </>
      )}

      <ExpenseForm projects={projects} />

      {/* List */}
      {expenses.length === 0 ? (
        <p className="rounded-xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
          No expenses yet. Use “Add an expense” above to submit a reimbursement or log a petty-cash
          hand bill.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-left font-semibold">Date</th>
                {isFinance && <th className="px-4 py-2 text-left font-semibold">Employee</th>}
                <th className="px-4 py-2 text-left font-semibold">Category</th>
                <th className="px-4 py-2 text-right font-semibold">Amount</th>
                <th className="px-4 py-2 text-right font-semibold">GST / ITC</th>
                <th className="px-4 py-2 text-left font-semibold">Status</th>
                <th className="px-4 py-2 text-right font-semibold">Receipt</th>
                {isFinance && <th className="px-4 py-2 text-right font-semibold">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {expenses.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">
                    {e.date
                      ? new Date(e.date).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                        })
                      : '—'}
                    {e.kind === 'petty_cash' && (
                      <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        petty
                      </span>
                    )}
                  </td>
                  {isFinance && <td className="px-4 py-2 text-foreground">{e.userName}</td>}
                  <td className="px-4 py-2">
                    <span className="text-foreground">{e.categoryLabel}</span>
                    {e.merchant && (
                      <span className="block text-xs text-muted-foreground">{e.merchant}</span>
                    )}
                    {e.projectName && (
                      <span className="block text-[11px] text-muted-foreground">
                        {e.projectName}
                        {e.billable ? ' · billable' : ''}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-foreground">
                    {formatINR(e.amount)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {e.gstAmount > 0 ? (
                      <span
                        className={e.itcClaimable ? 'text-emerald-700' : 'text-muted-foreground'}
                      >
                        {formatINR(e.gstAmount)}
                        <span className="block text-[10px]">
                          {e.itcClaimable ? 'claimable' : 'no credit'}
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-medium',
                        STATUS_STYLE[e.status] ?? 'bg-muted',
                      )}
                    >
                      {STATUS_LABEL[e.status] ?? e.status}
                    </span>
                    {e.status === 'reimbursed' && e.paymentRef && (
                      <span className="block text-[10px] text-muted-foreground">
                        ref {e.paymentRef}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {e.receiptUrl ? (
                      <a
                        href={`/api/attachments?path=${encodeURIComponent(e.receiptUrl)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-emerald-600 hover:text-emerald-700"
                      >
                        View
                      </a>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  {isFinance && (
                    <td className="px-4 py-2 text-right">
                      <ExpenseActions id={e.id} status={e.status} reimbursable={e.reimbursable} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        GST input-credit eligibility is advisory (Section 17(5) blocked credits encoded) — confirm
        with your CA before claiming. ITC is only counted on a proper tax invoice with a supplier
        GSTIN. Needs migration 0027.
      </p>
    </div>
  );
}

function MiniBars({ title, items }: { title: string; items: { name: string; value: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <h3 className="border-b border-border/70 px-4 py-2.5 text-sm font-semibold text-foreground">
        {title}
      </h3>
      <div className="space-y-2 p-4">
        {items.length === 0 ? (
          <p className="text-xs text-muted-foreground">No data yet.</p>
        ) : (
          items.map((i) => (
            <div key={i.name} className="grid grid-cols-[1fr_auto] items-center gap-2 text-sm">
              <div className="min-w-0">
                <span className="block truncate text-foreground">{i.name}</span>
                <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-accent">
                  <div
                    className="h-full rounded-full bg-emerald-500/70"
                    style={{ width: `${(i.value / max) * 100}%` }}
                  />
                </div>
              </div>
              <span className="tabular-nums text-muted-foreground">{formatINR(i.value)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
