import { CardGrid } from '@/components/ui/card-grid';
import { StatCard } from '@/components/ui/stat-card';
import { requireRole } from '@/lib/auth';
import { currentFy, fyLabel, recentFys } from '@/lib/fy';
import { ADMIN_ROLES, isAdmin } from '@/lib/roles';
import { cn, formatINR } from '@/lib/utils';
import { getFixedAssets } from '@/server/queries/fixed-assets';
import { Boxes, ChevronLeft, Landmark, TrendingDown, Wallet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { DisposeButton } from './_components/asset-actions';
import { AssetForm } from './_components/asset-form';

export const metadata: Metadata = { title: 'Fixed Assets — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

export default async function FixedAssetsPage({
  searchParams,
}: {
  searchParams: Promise<{ fy?: string }>;
}) {
  const session = await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));
  const canEdit = isAdmin(session.user.role);

  const { fy: fyParam } = await searchParams;
  const fyOptions = recentFys(4);
  const fy = fyParam && fyOptions.includes(fyParam) ? fyParam : currentFy();
  const { assets, summary } = await getFixedAssets(fy);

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
          Fixed assets & depreciation
        </h1>
        <p className="text-sm text-muted-foreground">
          {fyLabel(fy)} · Schedule II depreciation (WDV / SLM) · {summary.assetCount} live assets
        </p>
      </div>

      <CardGrid cols={4}>
        <StatCard
          label="Gross block"
          value={formatINR(summary.grossBlock)}
          icon={<Boxes />}
          hint="Total capitalised cost"
        />
        <StatCard
          label="Accumulated depreciation"
          value={formatINR(summary.accumulatedDep)}
          icon={<TrendingDown />}
          hint="To date"
        />
        <StatCard
          label="Net block (NBV)"
          value={formatINR(summary.netBlock)}
          icon={<Wallet />}
          hint="Carrying value on the balance sheet"
        />
        <StatCard
          label={`Depreciation ${fy}`}
          value={formatINR(summary.fyDepreciation)}
          icon={<Landmark />}
          hint="Charge to the P&L this year"
        />
      </CardGrid>

      {canEdit && <AssetForm />}

      {assets.length === 0 ? (
        <p className="rounded-xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-card">
          No assets in the register yet.
          {canEdit ? ' Use “Capitalise an asset” above to add one.' : ''}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-card">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-border/70 text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-left font-semibold">Asset</th>
                <th className="px-4 py-2 text-left font-semibold">Acquired</th>
                <th className="px-4 py-2 text-right font-semibold">Cost</th>
                <th className="px-4 py-2 text-right font-semibold">Dep. {fy}</th>
                <th className="px-4 py-2 text-right font-semibold">Accum.</th>
                <th className="px-4 py-2 text-right font-semibold">Net book value</th>
                {canEdit && <th className="px-4 py-2 text-right font-semibold">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {assets.map((a) => (
                <tr key={a.id} className={cn(a.disposed && 'opacity-55')}>
                  <td className="px-4 py-2">
                    <span className="font-medium text-foreground">{a.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {a.categoryLabel} · {a.method.toUpperCase()} · {a.usefulLifeYears}y
                      {a.disposed && ' · disposed'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">
                    {new Date(a.acquisitionDate).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: '2-digit',
                    })}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-foreground">
                    {formatINR(a.cost)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-amber-700">
                    {formatINR(a.fyDepreciation)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                    {formatINR(a.accumulated)}
                  </td>
                  <td className="px-4 py-2 text-right font-medium tabular-nums text-foreground">
                    {formatINR(a.nbv)}
                  </td>
                  {canEdit && (
                    <td className="px-4 py-2 text-right">
                      {!a.disposed && <DisposeButton id={a.id} />}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {summary.byCategory.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
          <h3 className="border-b border-border/70 px-4 py-2.5 text-sm font-semibold text-foreground">
            Net block by category
          </h3>
          <div className="divide-y divide-border/70">
            {summary.byCategory.map((c) => (
              <div
                key={c.label}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <span className="text-foreground">{c.label}</span>
                <span className="flex shrink-0 items-center gap-4 tabular-nums">
                  <span className="text-xs text-amber-700">dep {formatINR(c.fyDepreciation)}</span>
                  <span className="font-medium text-foreground">{formatINR(c.netBlock)}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Depreciation is computed per asset from Schedule II useful lives (WDV applies a 5% residual
        floor). Net block is the carrying value; the FY charge is what flows to the P&amp;L.
        Advisory — confirm rates with your CA. Needs migration 0028.
      </p>
    </div>
  );
}
