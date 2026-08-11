import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { requireRole } from '@/lib/auth';
import { PROCUREMENT_ROLES } from '@/lib/roles';
import { formatDate } from '@/lib/utils';
import { type DeliverySummaryRow, listDeliveries } from '@/server/queries/deliveries';
import { ArrowDownLeft, ArrowUpRight, PackageCheck, Plus, Truck } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Deliveries' };

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  draft: 'secondary',
  dispatched: 'info',
  delivered: 'success',
  cancelled: 'destructive',
};

function statusLabel(s: string): string {
  const m: Record<string, string> = {
    draft: 'Draft',
    dispatched: 'Dispatched',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
  };
  return m[s] ?? s;
}

interface PageProps {
  searchParams: Promise<{ direction?: string; search?: string }>;
}

export default async function DeliveriesPage({ searchParams }: PageProps) {
  await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/dashboard'));

  const params = await searchParams;
  const direction = params.direction ?? '';
  const search = params.search ?? '';

  let rows: DeliverySummaryRow[] = [];
  let loadError = false;

  try {
    rows = await listDeliveries({
      direction: direction || undefined,
      search: search || undefined,
    });
  } catch {
    loadError = true;
  }

  const outboundCount = rows.filter((r) => r.direction === 'outbound').length;
  const inboundCount = rows.filter((r) => r.direction === 'inbound').length;

  const TABS = [
    { label: 'All', value: '' },
    { label: 'Outbound', value: 'outbound' },
    { label: 'Inbound', value: 'inbound' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Logistics"
        title="Deliveries"
        description="Track outbound dispatch and inbound receipts with delivery challans."
        actions={
          <Button asChild>
            <Link href="/deliveries/new">
              <Plus className="size-4" />
              New Delivery
            </Link>
          </Button>
        }
      />

      {loadError && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          Could not load deliveries. Database may not be connected.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          label="Outbound"
          value={String(outboundCount)}
          icon={<Truck />}
          hint="Shipping to customers"
        />
        <StatCard
          label="Inbound"
          value={String(inboundCount)}
          icon={<PackageCheck />}
          hint="Receiving from suppliers"
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map((tab) => {
            const active = direction === tab.value;
            return (
              <Link
                key={tab.value || 'all'}
                href={`/deliveries?direction=${tab.value}${search ? `&search=${encodeURIComponent(search)}` : ''}`}
                className={
                  active
                    ? 'rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground'
                    : 'rounded-full border border-border bg-card px-4 py-1.5 text-sm font-medium text-muted-foreground hover:bg-accent'
                }
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
        <form method="get" className="flex gap-2">
          <input type="hidden" name="direction" value={direction} />
          <Input
            name="search"
            defaultValue={search}
            placeholder="Search party or doc number…"
            className="w-56"
          />
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
          {search && (
            <Button asChild variant="ghost" size="sm">
              <Link href={`/deliveries?direction=${direction}`}>Clear</Link>
            </Button>
          )}
        </form>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Truck />}
          title="No deliveries"
          description={
            search || direction
              ? 'No deliveries match your current filters.'
              : 'Create your first delivery challan to track dispatch and receipts.'
          }
          action={
            <Button asChild>
              <Link href="/deliveries/new">
                <Plus className="size-4" />
                New Delivery
              </Link>
            </Button>
          }
        />
      ) : (
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>DC#</TableHead>
                <TableHead>Direction</TableHead>
                <TableHead>Party</TableHead>
                <TableHead>Ref Doc</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono">
                    {r.docNumber ? (
                      <Link href={`/deliveries/${r.id}`} className="text-primary hover:underline">
                        {r.docNumber}
                      </Link>
                    ) : (
                      <Link
                        href={`/deliveries/${r.id}`}
                        className="italic text-muted-foreground hover:underline"
                      >
                        Inbound
                      </Link>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
                      {r.direction === 'outbound' ? (
                        <ArrowUpRight className="size-4 text-primary" />
                      ) : (
                        <ArrowDownLeft className="size-4 text-amber-600" />
                      )}
                      {r.direction === 'outbound' ? 'Outbound' : 'Inbound'}
                    </span>
                  </TableCell>
                  <TableCell className="font-medium text-foreground">{r.toFromName}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {r.refDocNumber ?? '—'}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{formatDate(r.docDate)}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[r.status] ?? 'secondary'}>
                      {statusLabel(r.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Link href={`/deliveries/${r.id}`} className="text-primary hover:underline">
                      View
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableCard>
      )}
    </div>
  );
}
