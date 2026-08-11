import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { requireRole } from '@/lib/auth';
import { PROCUREMENT_ROLES } from '@/lib/roles';
import { listWarehouses } from '@/server/queries/inventory';
import { listStockCounts } from '@/server/queries/stock-counts';
import { ChevronLeft, ClipboardCheck } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { InventoryHero } from '../_components/inventory-hero';
import { NewCountForm } from '../_components/new-count-form';

export const metadata = { title: 'Stock counts' };

const DATE_FMT = new Intl.DateTimeFormat('en-IN', {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
});

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

function statusBadge(status: string) {
  const map: Record<string, BadgeVariant> = {
    counting: 'warning',
    submitted: 'success',
    cancelled: 'secondary',
  };
  return <Badge variant={map[status] ?? 'secondary'}>{status}</Badge>;
}

export default async function StockCountsPage() {
  const session = await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/dashboard'));
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) redirect('/inventory');

  const [counts, warehouses] = await Promise.all([listStockCounts(orgId), listWarehouses(orgId)]);

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-3">
        <Link href="/inventory">
          <ChevronLeft className="size-4" />
          Inventory
        </Link>
      </Button>

      <InventoryHero
        eyebrow="Inventory · Stock-take"
        title="Cycle counts"
        description="Count a location's stock and post the variances to the ledger."
      />

      <NewCountForm warehouses={warehouses} />

      <Card>
        <CardContent className="p-0">
          {counts.length === 0 ? (
            <EmptyState
              className="border-0 shadow-none"
              icon={<ClipboardCheck />}
              title="No counts yet"
              description="Start a count above to reconcile physical stock against the system."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Created</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Lines</TableHead>
                  <TableHead>Counted by</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {counts.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {DATE_FMT.format(c.createdAt)}
                    </TableCell>
                    <TableCell className="text-sm">
                      {c.locationName}
                      <span className="ml-1 font-mono text-xs text-muted-foreground">
                        {c.locationCode}
                      </span>
                    </TableCell>
                    <TableCell>{statusBadge(c.status)}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.lineCount}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {c.countedByName ?? '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/inventory/counts/${c.id}`}>
                          {c.status === 'counting' ? 'Continue' : 'View'}
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
