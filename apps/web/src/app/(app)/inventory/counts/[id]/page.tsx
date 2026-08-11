import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { getStockCountDetail } from '@/server/queries/stock-counts';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { CountEntryForm } from '../../_components/count-entry-form';
import { InventoryHero } from '../../_components/inventory-hero';

export const metadata = { title: 'Stock count' };

const NUM = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

export default async function StockCountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/dashboard'));
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) redirect('/inventory');

  const { id } = await params;
  const count = await getStockCountDetail(id, orgId);
  if (!count) notFound();

  const statusVariant: BadgeVariant =
    count.status === 'submitted'
      ? 'success'
      : count.status === 'cancelled'
        ? 'secondary'
        : 'warning';

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-3">
        <Link href="/inventory/counts">
          <ChevronLeft className="size-4" />
          Counts
        </Link>
      </Button>

      <InventoryHero
        eyebrow="Inventory · Stock-take"
        title={`Count · ${count.locationName}`}
        description={`Location ${count.locationCode}${count.note ? ` · ${count.note}` : ''}`}
      />

      <div className="flex items-center gap-2">
        <Badge variant={statusVariant}>{count.status}</Badge>
        <span className="text-sm text-muted-foreground">{count.lines.length} items</span>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{count.status === 'counting' ? 'Enter counts' : 'Count result'}</CardTitle>
          {count.status === 'counting' && (
            <p className="text-sm text-muted-foreground">
              Enter the physical count per item. On submit, non-zero variances post adjustment
              movements to the ledger.
            </p>
          )}
        </CardHeader>
        <CardContent className={count.status === 'counting' ? '' : 'p-0'}>
          {count.status === 'counting' ? (
            <CountEntryForm countId={count.id} lines={count.lines} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">System</TableHead>
                  <TableHead className="text-right">Counted</TableHead>
                  <TableHead className="text-right">Variance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {count.lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="text-sm">
                      {l.name}
                      <span className="ml-1 font-mono text-xs text-muted-foreground">{l.code}</span>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {NUM.format(l.systemQty)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {l.countedQty != null ? NUM.format(l.countedQty) : '—'}
                    </TableCell>
                    <TableCell
                      className={`text-right font-mono text-xs tabular-nums ${
                        l.variance == null || l.variance === 0
                          ? 'text-muted-foreground'
                          : l.variance > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-destructive'
                      }`}
                    >
                      {l.variance == null
                        ? '—'
                        : `${l.variance > 0 ? '+' : ''}${NUM.format(l.variance)}`}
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
