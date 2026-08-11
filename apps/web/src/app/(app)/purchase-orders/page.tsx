import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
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
import { type POSummaryRow, listPurchaseOrders } from '@/server/queries/purchase-orders';
import { AlertTriangle, PackageCheck, Plus, ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Purchase orders' };

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

const STATUS_VARIANT: Record<string, BadgeVariant> = {
  draft: 'secondary',
  sent: 'info',
  approved: 'success',
  partially_received: 'warning',
  received: 'success',
  cancelled: 'destructive',
};

function getStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    draft: 'Draft',
    sent: 'Sent',
    approved: 'Approved',
    partially_received: 'Partially Received',
    received: 'Received',
    cancelled: 'Cancelled',
  };
  return labels[status] ?? status;
}

const STATUS_FILTERS = [
  { label: 'All', value: '' },
  { label: 'Draft', value: 'draft' },
  { label: 'Sent', value: 'sent' },
  { label: 'Approved', value: 'approved' },
  { label: 'Partially Received', value: 'partially_received' },
  { label: 'Received', value: 'received' },
  { label: 'Cancelled', value: 'cancelled' },
];

interface PageProps {
  searchParams: Promise<{ status?: string }>;
}

export default async function PurchaseOrdersPage({ searchParams }: PageProps) {
  await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/dashboard'));

  const params = await searchParams;
  const statusFilter = params.status ?? '';

  let rows: POSummaryRow[] = [];
  let openCount = 0;
  let receivedCount = 0;
  let loadError = false;

  try {
    rows = await listPurchaseOrders();
    openCount = rows.filter((r) => ['draft', 'sent', 'approved'].includes(r.status)).length;
    receivedCount = rows.filter((r) =>
      ['received', 'partially_received'].includes(r.status),
    ).length;
  } catch {
    loadError = true;
  }

  const filtered = statusFilter ? rows.filter((r) => r.status === statusFilter) : rows;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Procurement"
        title="Purchase orders"
        description="Quantity-only orders. Rates and amounts are entered on the vendor bill."
        actions={
          <Button asChild>
            <Link href="/purchase-orders/new">
              <Plus className="size-4" />
              New PO
            </Link>
          </Button>
        }
      />

      {loadError ? (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>Could not load purchase orders. Database may not be connected.</p>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          label="Open POs"
          value={String(openCount)}
          icon={<ShoppingCart />}
          hint="Draft, sent or approved"
        />
        <StatCard
          label="Received"
          value={String(receivedCount)}
          icon={<PackageCheck />}
          hint="Fully or partially received"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((f) => {
          const active = statusFilter === f.value;
          return (
            <Link
              key={f.value || 'all'}
              href={f.value ? `/purchase-orders?status=${f.value}` : '/purchase-orders'}
              className={
                active
                  ? 'rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground'
                  : 'rounded-full border border-border bg-card px-4 py-1.5 text-sm font-medium text-muted-foreground hover:bg-accent'
              }
            >
              {f.label}
            </Link>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart />}
          title="No purchase orders"
          description={
            statusFilter
              ? 'No purchase orders match this status filter.'
              : 'Create your first purchase order to start procurement.'
          }
          action={
            <Button asChild>
              <Link href="/purchase-orders/new">
                <Plus className="size-4" />
                New PO
              </Link>
            </Button>
          }
        />
      ) : (
        <TableCard>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PO#</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono">
                    <Link
                      href={`/purchase-orders/${r.id}`}
                      className="text-primary hover:underline"
                    >
                      {r.docNumber}
                    </Link>
                  </TableCell>
                  <TableCell className="font-medium text-foreground">{r.supplierName}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDate(r.docDate)}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[r.status] ?? 'secondary'}>
                      {getStatusLabel(r.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`/purchase-orders/${r.id}`}
                      className="text-primary hover:underline"
                    >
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
