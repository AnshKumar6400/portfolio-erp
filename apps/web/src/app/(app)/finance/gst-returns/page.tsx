import { CardGrid } from '@/components/ui/card-grid';
import { StatCard } from '@/components/ui/stat-card';
import { requireRole } from '@/lib/auth';
import { currentFy, fyLabel, recentFys } from '@/lib/fy';
import { ADMIN_ROLES, isAdmin } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { getLatestGstLedger } from '@/server/queries/gst-ledger';
import { getGstReturns } from '@/server/queries/gst-returns';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  ChevronLeft,
  FileSpreadsheet,
  Landmark,
  Scale,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { GstLedgerUpload } from './_components/gst-ledger-upload';

export const metadata: Metadata = { title: 'GST Returns — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

function SplitRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums font-medium text-foreground">{formatINR(value)}</span>
    </div>
  );
}

export default async function GstReturnsPage({
  searchParams,
}: {
  searchParams: Promise<{ fy?: string }>;
}) {
  const session = await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));
  const canManage = isAdmin(session.user.role);

  const { fy: fyParam } = await searchParams;
  const fyOptions = recentFys(4);
  const fy = fyParam && fyOptions.includes(fyParam) ? fyParam : currentFy();
  const [g, portal] = await Promise.all([getGstReturns(fy), getLatestGstLedger()]);

  const hasActivity = g.output.total > 0 || g.itc.eligibleTotal > 0 || g.blockedCredit > 0;
  // Portal Credit Ledger (cumulative ITC balance) vs ERP ITC accrued this FY.
  const itcDelta = portal ? portal.creditBalance - g.itc.eligibleTotal : 0;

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
        <h1 className="text-2xl font-bold tracking-tight text-foreground">GST returns</h1>
        <p className="text-sm text-muted-foreground">
          {fyLabel(fy)} · indicative GSTR-1 / 3B · as of{' '}
          {new Date(g.generatedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
        </p>
      </div>

      {/* 3B headline */}
      <CardGrid cols={4}>
        <StatCard
          label="Output tax (GSTR-1)"
          value={formatINR(g.output.total)}
          icon={<ArrowUpCircle />}
          hint={`${g.output.invoiceCount} tax invoices`}
        />
        <StatCard
          label="Eligible ITC"
          value={formatINR(g.itc.eligibleTotal)}
          icon={<ArrowDownCircle />}
          hint="Bills + ITC-eligible expenses"
        />
        <StatCard
          label="Net GST payable (3B)"
          value={formatINR(g.netPayable)}
          icon={<Landmark />}
          hint={g.netPayable > 0 ? 'Cash to deposit' : 'Fully offset by credit'}
        />
        <StatCard
          label={g.itcCarryForward > 0 ? 'ITC carry-forward' : 'Net liability vs ITC'}
          value={g.itcCarryForward > 0 ? formatINR(g.itcCarryForward) : formatINR(g.output.total)}
          icon={<Scale />}
          hint={
            g.itcCarryForward > 0 ? 'Excess credit to next period' : 'Output before credit offset'
          }
        />
      </CardGrid>

      {/* GST portal position (manual upload — replaces the unavailable API) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="size-4 text-emerald-600" />
          <h2 className="text-sm font-semibold text-foreground">GST portal position</h2>
          {portal && (
            <span className="text-xs text-muted-foreground">
              as of {new Date(portal.asOf).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
              {portal.fileName ? ` · ${portal.fileName}` : ''}
            </span>
          )}
        </div>

        {canManage && <GstLedgerUpload hasSnapshot={portal != null} />}

        {portal ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <StatCard
                label="Credit ledger (ITC available)"
                value={formatINR(portal.creditBalance)}
                icon={<ArrowDownCircle />}
                hint="Per the GST portal"
              />
              <StatCard
                label="Cash ledger"
                value={formatINR(portal.cashBalance)}
                icon={<Landmark />}
                hint="Deposited, available to pay GST"
              />
              <StatCard
                label="Liability register"
                value={formatINR(portal.liabilityBalance)}
                icon={<Scale />}
                hint="Outstanding per the portal"
              />
            </div>

            <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
              <table className="w-full min-w-[600px] text-sm">
                <thead>
                  <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-2 text-left font-semibold">Ledger / register</th>
                    <th className="px-4 py-2 text-right font-semibold">IGST</th>
                    <th className="px-4 py-2 text-right font-semibold">CGST</th>
                    <th className="px-4 py-2 text-right font-semibold">SGST</th>
                    <th className="px-4 py-2 text-right font-semibold">CESS</th>
                    <th className="px-4 py-2 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {portal.balances.map((b) => (
                    <tr key={b.key} className={cn(b.total === 0 && 'opacity-55')}>
                      <td className="px-4 py-2">
                        <span className="text-foreground">{b.label}</span>
                        <span className="block text-[11px] text-muted-foreground">{b.hint}</span>
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                        {b.igst ? formatINR(b.igst) : '—'}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                        {b.cgst ? formatINR(b.cgst) : '—'}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                        {b.sgst ? formatINR(b.sgst) : '—'}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                        {b.cess ? formatINR(b.cess) : '—'}
                      </td>
                      <td className="px-4 py-2 text-right font-medium tabular-nums text-foreground">
                        {b.total ? formatINR(b.total) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Reconciliation: portal (cumulative) vs ERP (this FY) */}
            <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
              <h3 className="mb-2 text-sm font-semibold text-foreground">
                Reconciliation vs ERP books
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Portal ITC balance
                  </p>
                  <p className="text-base font-semibold tabular-nums text-foreground">
                    {formatINR(portal.creditBalance)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    ERP ITC accrued ({fyLabel(fy)})
                  </p>
                  <p className="text-base font-semibold tabular-nums text-foreground">
                    {formatINR(g.itc.eligibleTotal)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Difference
                  </p>
                  <p
                    className={cn(
                      'text-base font-semibold tabular-nums',
                      Math.abs(itcDelta) < 1 ? 'text-emerald-700' : 'text-amber-700',
                    )}
                  >
                    {Math.abs(itcDelta) < 1 ? 'In line' : formatINR(Math.abs(itcDelta))}
                  </p>
                </div>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                The portal Credit Ledger is a <span className="font-medium">cumulative</span>{' '}
                balance (net of all utilisation to date); ERP ITC is what your books accrued{' '}
                <span className="font-medium">this fiscal year</span>. Use the difference as a
                directional check, not an exact tie — large gaps usually mean suppliers haven&apos;t
                filed (ITC not yet in 2B) or ITC was utilised against earlier liability.
              </p>
            </div>
          </>
        ) : (
          <p className="rounded-xl border border-dashed border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
            No GST portal ledger imported yet.{' '}
            {canManage
              ? 'Download "Ledger Details" from the GST portal and upload it above to track the authoritative Cash / ITC / liability balances here — no API needed.'
              : 'An accountant can upload the portal "Ledger Details" export to track the authoritative balances here.'}
          </p>
        )}
      </section>

      {/* Output vs Input split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
          <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
            <h3 className="text-sm font-semibold text-foreground">Output tax — outward supplies</h3>
            <span className="text-xs text-muted-foreground">
              Taxable {formatINR(g.output.taxableValue)}
            </span>
          </div>
          <div className="divide-y divide-border/70">
            <SplitRow label="CGST" value={g.output.cgst} />
            <SplitRow label="SGST / UTGST" value={g.output.sgst} />
            <SplitRow label="IGST" value={g.output.igst} />
            <div className="flex items-center justify-between gap-3 bg-accent/40 px-4 py-2.5 text-sm font-semibold">
              <span className="text-foreground">Total output tax</span>
              <span className="tabular-nums text-foreground">{formatINR(g.output.total)}</span>
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
          <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
            <h3 className="text-sm font-semibold text-foreground">Input tax credit (ITC)</h3>
            <span className="text-xs text-muted-foreground">
              Purchases {formatINR(g.itc.bills.taxableValue)}
            </span>
          </div>
          <div className="divide-y divide-border/70">
            <SplitRow label="Vendor bills — CGST" value={g.itc.bills.cgst} />
            <SplitRow label="Vendor bills — SGST / UTGST" value={g.itc.bills.sgst} />
            <SplitRow label="Vendor bills — IGST" value={g.itc.bills.igst} />
            <SplitRow label="ITC-eligible expenses" value={g.itc.expenses} />
            <div className="flex items-center justify-between gap-3 bg-accent/40 px-4 py-2.5 text-sm font-semibold">
              <span className="text-foreground">Total eligible ITC</span>
              <span className="tabular-nums text-foreground">{formatINR(g.itc.eligibleTotal)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ITC reconciliation + blocked credit */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">
            GSTR-2B matched
          </p>
          <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
            {formatINR(g.itc.matched)}
          </p>
          <p className="text-xs text-muted-foreground">Reconciled with supplier filings</p>
        </div>
        <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">
            To reconcile
          </p>
          <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
            {formatINR(g.itc.unmatched)}
          </p>
          <p className="text-xs text-muted-foreground">Bill ITC not yet matched to 2B</p>
        </div>
        <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-600">
            ITC not claimable
          </p>
          <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
            {formatINR(g.blockedCredit)}
          </p>
          <p className="text-xs text-muted-foreground">Hand bills / Section 17(5) blocks</p>
        </div>
      </div>

      {/* Monthly statement */}
      <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-4 py-2 text-left font-semibold">Month</th>
              <th className="px-4 py-2 text-right font-semibold">Taxable sales</th>
              <th className="px-4 py-2 text-right font-semibold">Output tax</th>
              <th className="px-4 py-2 text-right font-semibold">ITC</th>
              <th className="px-4 py-2 text-right font-semibold">Net payable</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {g.months.map((m) => {
              const empty = m.outputTax === 0 && m.itc === 0;
              return (
                <tr key={m.key} className={cn(empty && 'opacity-45')}>
                  <td className="px-4 py-2 text-foreground">{m.label}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                    {m.taxableSales > 0 ? formatINR(m.taxableSales) : '—'}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-foreground">
                    {m.outputTax > 0 ? formatINR(m.outputTax) : '—'}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-emerald-700">
                    {m.itc > 0 ? formatINR(m.itc) : '—'}
                  </td>
                  <td className="px-4 py-2 text-right font-medium tabular-nums text-foreground">
                    {m.net > 0 ? formatINR(m.net) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-foreground/20 bg-accent/40 font-semibold">
              <td className="px-4 py-2.5 text-foreground">FY total</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                {formatINR(g.output.taxableValue)}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                {formatINR(g.output.total)}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">
                {formatINR(g.itc.eligibleTotal)}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                {formatINR(g.netPayable)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {!hasActivity && (
        <p className="rounded-xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
          No GST activity recorded for {fyLabel(fy)} yet — raise tax invoices and record vendor
          bills to populate this view.
        </p>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Indicative management view of GST position — output tax from submitted tax invoices, input
        credit from vendor bills and ITC-eligible expenses, net of Section 17(5) blocked credits and
        hand bills. Net payable floors at ₹0; excess credit carries forward. This is not a filed
        return — reconcile with the GST portal (GSTR-2B) and confirm with your CA before filing.
      </p>
    </div>
  );
}
