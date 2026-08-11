import { auth, requireRole } from '@/lib/auth';
import { INTERNAL_ROLES } from '@/lib/roles';
import { cn, formatDate, formatINR } from '@/lib/utils';
import {
  type DashboardTile,
  getAgeingPayables,
  getAgeingPayablesBuckets,
  getAgeingReceivables,
  getAgeingReceivablesBuckets,
  getCashPosition,
  getGstLiability,
  getIrpHealth,
  getMtdRevenue,
  getPayables,
  getPendingApprovalsCount,
  getPendingIrnItems,
  getReceivables,
  getRevenueTrend,
  getWipValue,
} from '@/server/queries/dashboard';
import { getLowStockItems } from '@/server/queries/inventory';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowRight,
  ArrowUpCircle,
  BadgeCheck,
  CheckSquare,
  FileClock,
  Landmark,
  type LucideIcon,
  Receipt,
  ServerCog,
  TrendingDown,
  TrendingUp,
  Wallet,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { CockpitHero, HeroStat } from './_components/cockpit-hero';
import { CockpitTile } from './_components/cockpit-tile';
import { CompanyPulseCard } from './_components/company-pulse';
import { RevenueTrend } from './_components/revenue-trend';
import { TransparencyWidget } from './_components/transparency-widget';

export const experimental_ppr = true;
export const metadata = { title: 'Dashboard' };

import { redirect } from 'next/navigation';

const TILE_ICONS: Record<string, LucideIcon> = {
  Cash: Wallet,
  'MTD Revenue': TrendingUp,
  Receivables: ArrowDownCircle,
  Payables: ArrowUpCircle,
  'GST Liability': Landmark,
  WIP: Wrench,
  'IRN Pending': FileClock,
  'IRP Status': ServerCog,
  'Ageing Receivables': Receipt,
  'Ageing Payables': Receipt,
  'Pending Approvals': CheckSquare,
};

// Drill-down targets so each metric tile links to its source page.
const TILE_HREF: Record<string, string> = {
  Cash: '/payments',
  'MTD Revenue': '/sales/invoices',
  Receivables: '/sales/invoices',
  Payables: '/vendor-bills',
  'GST Liability': '/gst',
  WIP: '/projects',
  'IRN Pending': '/sales/invoices',
  'IRP Status': '/gst',
  'Ageing Receivables': '/sales/invoices',
  'Ageing Payables': '/vendor-bills',
  'Pending Approvals': '/approvals',
};

export default async function DashboardPage() {
  await requireRole(INTERNAL_ROLES).catch(() => redirect('/login'));
  return (
    <div className="space-y-6">
      {/* Hero chrome + live clock render instantly (PPR); the headline KPIs stream in. */}
      <CockpitHero
        eyebrow="System Online"
        title="CEO Cockpit"
        description="Live view of cash, revenue, working capital and compliance — streaming in real time."
        headlineSlot={
          <Suspense fallback={<HeroHeadlineSkeleton />}>
            <HeroHeadline />
          </Suspense>
        }
      />

      <Suspense fallback={null}>
        <TransparencyWidget />
      </Suspense>

      <Suspense fallback={null}>
        <CompanyPulseCard />
      </Suspense>

      <Suspense fallback={null}>
        <AttentionPanel />
      </Suspense>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Suspense fallback={<TileSkeleton label="Cash" />}>
          <Tile loader={getCashPosition} />
        </Suspense>
        <Suspense fallback={<TileSkeleton label="MTD Revenue" />}>
          <Tile loader={getMtdRevenue} />
        </Suspense>
        <Suspense fallback={<TileSkeleton label="Receivables" />}>
          <Tile loader={getReceivables} />
        </Suspense>
        <Suspense fallback={<TileSkeleton label="Payables" />}>
          <Tile loader={getPayables} />
        </Suspense>
        <Suspense fallback={<TileSkeleton label="GST Liability" />}>
          <Tile loader={getGstLiability} />
        </Suspense>
        <Suspense fallback={<TileSkeleton label="WIP" />}>
          <Tile loader={getWipValue} />
        </Suspense>
        <Suspense fallback={<TileSkeleton label="IRN Pending" />}>
          <Tile loader={getPendingIrnItems} />
        </Suspense>
        <Suspense fallback={<TileSkeleton label="IRP Status" />}>
          <Tile loader={getIrpHealth} />
        </Suspense>
        <Suspense fallback={<TileSkeleton label="Ageing Receivables" />}>
          <Tile loader={getAgeingReceivables} />
        </Suspense>
        <Suspense fallback={<TileSkeleton label="Ageing Payables" />}>
          <Tile loader={getAgeingPayables} />
        </Suspense>
        <Suspense fallback={<TileSkeleton label="Pending Approvals" />}>
          <Tile loader={getPendingApprovalsCount} />
        </Suspense>
      </div>

      {/* Trend + AR/AP ageing share one desktop row to keep the cockpit short */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Suspense fallback={<RevenueTrendSkeleton />}>
          <RevenueTrendSection />
        </Suspense>
        <Suspense fallback={<AgeingSkeleton />}>
          <ReceivablesAgeingSection />
        </Suspense>
        <Suspense fallback={<AgeingSkeleton />}>
          <PayablesAgeingSection />
        </Suspense>
      </div>
    </div>
  );
}

/** Three headline KPIs promoted into the hero strip. Streamed via Suspense. */
async function HeroHeadline() {
  const [cash, revenue, receivables] = await Promise.all([
    getCashPosition(),
    getMtdRevenue(),
    getReceivables(),
  ]);
  const fmt = (t: DashboardTile) =>
    typeof t.value === 'number' && t.format === 'inr' ? formatINR(t.value) : String(t.value);
  return (
    <>
      <HeroStat label="Cash Position" value={fmt(cash)} icon={<Wallet />} />
      <HeroStat label="MTD Revenue" value={fmt(revenue)} icon={<TrendingUp />} />
      <HeroStat label="Receivables" value={fmt(receivables)} icon={<ArrowDownCircle />} />
    </>
  );
}

function HeroHeadlineSkeleton() {
  return (
    <>
      {['k1', 'k2', 'k3'].map((k) => (
        <div key={k} className="flex items-center gap-3 bg-[#0b1322] px-6 py-4">
          <div className="size-9 shrink-0 animate-pulse rounded-lg bg-white/10" />
          <div className="space-y-1.5">
            <div className="h-2.5 w-20 animate-pulse rounded bg-white/10" />
            <div className="h-4 w-24 animate-pulse rounded bg-white/10" />
          </div>
        </div>
      ))}
    </>
  );
}

async function RevenueTrendSection() {
  const points = await getRevenueTrend(6);
  // Hide entirely when there's no data (or the query degraded) — no empty chart.
  if (points.length === 0 || points.every((p) => p.total === 0)) return null;
  return <RevenueTrend points={points} />;
}

function RevenueTrendSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <div className="flex items-center justify-between px-5 pt-4">
        <div className="h-4 w-28 animate-pulse rounded bg-muted" />
        <div className="h-5 w-20 animate-pulse rounded bg-muted" />
      </div>
      <div className="mx-5 mt-4 mb-6 h-24 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

function AgeingCard({
  title,
  icon,
  data,
  unit,
}: {
  title: string;
  icon: React.ReactNode;
  data: {
    buckets: { label: string; amount: number; count: number }[];
    totalAmount: number;
    totalCount: number;
  };
  unit: string;
}) {
  const max = Math.max(...data.buckets.map((b) => b.amount), 1);
  const lastIdx = data.buckets.length - 1;
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <div className="flex items-center gap-2.5 border-b border-border px-5 py-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500/15 to-emerald-500/5 text-emerald-600 ring-1 ring-inset ring-emerald-500/20 [&_svg]:size-4 dark:text-emerald-300">
          {icon}
        </span>
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      </div>
      <div className="space-y-3.5 px-5 py-4">
        {data.buckets.map((b, i) => {
          const pct = Math.round((b.amount / max) * 100);
          // Older buckets run "hotter" — a truthful risk cue, not decoration.
          const fill =
            i === lastIdx
              ? 'from-red-500 to-orange-400'
              : i === lastIdx - 1
                ? 'from-amber-500 to-yellow-400'
                : 'from-emerald-500 to-cyan-400';
          return (
            <div key={b.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  {b.label} <span className="text-xs">days</span>
                </span>
                <div className="flex items-baseline gap-2 text-right">
                  <span className="font-semibold tabular-nums text-foreground">
                    {formatINR(b.amount)}
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">({b.count})</span>
                </div>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={cn('rc-bar-grow h-full rounded-full bg-gradient-to-r', fill)}
                  style={{ width: `${Math.max(pct, b.amount > 0 ? 4 : 0)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between border-t border-border bg-muted/40 px-5 py-3 text-xs">
        <span className="text-muted-foreground">
          {data.totalCount} {unit}
        </span>
        <span className="font-semibold tabular-nums text-foreground">
          {formatINR(data.totalAmount)}
        </span>
      </div>
    </div>
  );
}

async function ReceivablesAgeingSection() {
  const data = await getAgeingReceivablesBuckets();
  if (data.totalCount === 0) return null;
  return (
    <AgeingCard title="Receivables Ageing" icon={<ArrowDownCircle />} data={data} unit="invoices" />
  );
}

async function PayablesAgeingSection() {
  const data = await getAgeingPayablesBuckets();
  if (data.totalCount === 0) return null;
  return <AgeingCard title="Payables Ageing" icon={<ArrowUpCircle />} data={data} unit="bills" />;
}

type Tone = 'destructive' | 'warning' | 'info';

const TONE: Record<Tone, { border: string; icon: string }> = {
  destructive: { border: 'border-l-red-500', icon: 'bg-red-50 text-red-600' },
  warning: { border: 'border-l-amber-500', icon: 'bg-amber-50 text-amber-600' },
  info: { border: 'border-l-blue-500', icon: 'bg-blue-50 text-blue-600' },
};

function ActionCard({
  Icon,
  title,
  hint,
  href,
  tone,
}: {
  Icon: LucideIcon;
  title: string;
  hint: string;
  href: string;
  tone: Tone;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'group flex items-center gap-3 rounded-xl border border-l-4 border-border/70 bg-card p-4 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-pop',
        TONE[tone].border,
      )}
    >
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg [&_svg]:size-[18px]',
          TONE[tone].icon,
        )}
      >
        <Icon />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-foreground">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{hint}</p>
      </div>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

/** "Needs attention" action queue, composed from existing read-only loaders. */
async function AttentionPanel() {
  const [approvals, irn, recvAgeing] = await Promise.all([
    getPendingApprovalsCount(),
    getPendingIrnItems(),
    getAgeingReceivablesBuckets(),
  ]);

  // Low-stock count (best-effort; degrades to nothing before migration 0018).
  let lowStockCount = 0;
  try {
    const session = await auth();
    const orgId = (session?.user as { orgId?: string } | undefined)?.orgId;
    if (orgId) lowStockCount = (await getLowStockItems(orgId)).length;
  } catch {
    lowStockCount = 0;
  }

  const approvalsCount = Number(approvals.value) || 0;
  const irnCount = Number(irn.value) || 0;
  const aged = recvAgeing.buckets.at(-1);
  const agedCount = aged?.count ?? 0;

  const items: Array<{
    key: string;
    Icon: LucideIcon;
    title: string;
    hint: string;
    href: string;
    tone: Tone;
  }> = [];

  if (aged && agedCount > 0) {
    items.push({
      key: 'aged',
      Icon: AlertCircle,
      title: `${agedCount} receivable${agedCount === 1 ? '' : 's'} in ${aged.label} days`,
      hint: `${formatINR(aged.amount)} outstanding`,
      href: '/sales/invoices',
      tone: 'destructive',
    });
  }
  if (approvalsCount > 0) {
    items.push({
      key: 'approvals',
      Icon: CheckSquare,
      title: `${approvalsCount} pending approval${approvalsCount === 1 ? '' : 's'}`,
      hint: 'Awaiting a decision',
      href: '/approvals',
      tone: 'warning',
    });
  }
  if (irnCount > 0) {
    items.push({
      key: 'irn',
      Icon: FileClock,
      title: `${irnCount} e-invoice${irnCount === 1 ? '' : 's'} pending IRN`,
      hint: 'Generate IRN to stay compliant',
      href: '/sales/invoices',
      tone: 'info',
    });
  }
  if (lowStockCount > 0) {
    items.push({
      key: 'low-stock',
      Icon: TrendingDown,
      title: `${lowStockCount} item${lowStockCount === 1 ? '' : 's'} low on stock`,
      hint: 'At or below reorder point',
      href: '/inventory',
      tone: 'warning',
    });
  }

  if (items.length === 0) return null;

  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <span className="rc-glow-pulse inline-flex size-2 rounded-full bg-amber-500" aria-hidden />
        Needs attention
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(({ key, ...it }) => (
          <ActionCard key={key} {...it} />
        ))}
      </div>
    </section>
  );
}

async function Tile({ loader }: { loader: () => Promise<DashboardTile> }) {
  const data = await loader();
  const isNumeric = typeof data.value === 'number';
  const display =
    data.format === 'inr' && isNumeric ? formatINR(data.value as number) : String(data.value);

  const Icon = TILE_ICONS[data.label] ?? BadgeCheck;
  const href = TILE_HREF[data.label];

  const tile = (
    <CockpitTile
      label={data.label}
      displayValue={display}
      numericValue={isNumeric ? (data.value as number) : null}
      format={data.format === 'inr' ? 'inr' : 'text'}
      icon={<Icon />}
      hint={data.hint ?? `As of ${formatDate(data.asOf)}`}
    />
  );

  return href ? (
    <Link
      href={href}
      className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {tile}
    </Link>
  ) : (
    tile
  );
}

function TileSkeleton({ label }: { label: string }) {
  const Icon = TILE_ICONS[label] ?? AlertCircle;
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card p-5 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500/15 to-emerald-500/5 text-emerald-600 ring-1 ring-inset ring-emerald-500/20 [&_svg]:size-[18px] dark:text-emerald-300">
          <Icon />
        </span>
      </div>
      <div className="mt-3 h-7 w-24 animate-pulse rounded bg-muted" />
      <div className="mt-2.5 h-3 w-16 animate-pulse rounded bg-muted" />
    </div>
  );
}

function AgeingSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <div className="border-b border-border px-5 py-4">
        <div className="h-4 w-36 animate-pulse rounded bg-muted" />
      </div>
      <div className="space-y-4 p-5">
        {['r1', 'r2', 'r3', 'r4'].map((k) => (
          <div key={k} className="space-y-1.5">
            <div className="h-4 w-full animate-pulse rounded bg-muted" />
            <div className="h-1.5 w-full animate-pulse rounded-full bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
