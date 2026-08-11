import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
  getItemReorder,
  getStockByLocation,
  getStockMovements,
  getStockOnHand,
  listWarehouses,
} from '@/server/queries/inventory';
import { AlertTriangle, ChevronLeft, Gauge, History, Warehouse } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { GlassStat } from '../_components/glass-stat';
import { InventoryHero } from '../_components/inventory-hero';
import { ItemStockActions } from '../_components/item-stock-actions';

export const metadata = { title: 'Stock movements' };

const DATE_FMT = new Intl.DateTimeFormat('en-IN', {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const NUM_FMT = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 3 });

type BadgeVariant = 'success' | 'warning' | 'info' | 'secondary' | 'destructive' | 'outline';

function kindBadge(kind: string) {
  const map: Record<string, BadgeVariant> = {
    purchase: 'success',
    sale: 'info',
    adjustment: 'warning',
    opening: 'secondary',
    build_consume: 'outline',
  };
  return <Badge variant={map[kind] ?? 'secondary'}>{kind.replace('_', ' ')}</Badge>;
}

interface PageProps {
  params: Promise<{ itemId: string }>;
}

export default async function StockMovementsPage({ params }: PageProps) {
  const session = await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/dashboard'));
  const { itemId } = await params;

  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) redirect('/inventory');

  // Verify item exists in this org's stock
  let itemName = '';
  let onHand = 0;
  let movements: Awaited<ReturnType<typeof getStockMovements>> = [];
  let byLocation: Awaited<ReturnType<typeof getStockByLocation>> = [];
  let warehouses: Awaited<ReturnType<typeof listWarehouses>> = [];
  let reorder: Awaited<ReturnType<typeof getItemReorder>> = {
    reorderPoint: null,
    reorderQty: null,
  };
  let loadError = false;

  try {
    const [allStock, movs, locs, whs, ro] = await Promise.all([
      getStockOnHand(orgId),
      getStockMovements(itemId, orgId),
      getStockByLocation(itemId, orgId),
      listWarehouses(orgId),
      getItemReorder(itemId, orgId),
    ]);
    const item = allStock.find((r) => r.itemId === itemId);
    if (!item) notFound();
    itemName = `${item.code} — ${item.name}`;
    onHand = item.onHand;
    movements = movs;
    byLocation = locs;
    warehouses = whs;
    reorder = ro;
  } catch {
    loadError = true;
  }

  const maxLocationQty = Math.max(...byLocation.map((l) => Math.abs(l.onHand)), 1);

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-3">
        <Link href="/inventory">
          <ChevronLeft className="size-4" />
          Inventory
        </Link>
      </Button>

      <InventoryHero
        eyebrow="Inventory · Item"
        title="Stock movements"
        description={itemName || 'Item stock ledger'}
      />

      {loadError && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>Could not load movements. The database may not be connected.</p>
        </div>
      )}

      {!loadError && (
        <>
          <GlassStat
            className="sm:max-w-xs"
            label="Current on-hand quantity"
            value={
              <span
                className={
                  onHand <= 0 ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {NUM_FMT.format(onHand)}
              </span>
            }
            icon={<Gauge />}
          />

          {byLocation.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Warehouse className="size-4 text-muted-foreground" />
                  Stock by location
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  On-hand split across stores · from the stock ledger
                </p>
              </CardHeader>
              <CardContent className="space-y-3.5">
                {byLocation.map((loc) => {
                  const pct = Math.round((Math.abs(loc.onHand) / maxLocationQty) * 100);
                  return (
                    <div key={loc.locationId ?? 'unassigned'} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-foreground">
                          {loc.name}
                          <span className="ml-2 font-mono text-xs text-muted-foreground">
                            {loc.code}
                          </span>
                        </span>
                        <span
                          className={`font-mono text-sm font-semibold tabular-nums ${
                            loc.onHand < 0 ? 'text-destructive' : 'text-foreground'
                          }`}
                        >
                          {NUM_FMT.format(loc.onHand)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="rc-bar-grow h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400"
                          style={{ width: `${Math.max(pct, loc.onHand !== 0 ? 4 : 0)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          <ItemStockActions
            itemId={itemId}
            warehouses={warehouses}
            reorderPoint={reorder.reorderPoint}
            reorderQty={reorder.reorderQty}
          />

          <Card>
            <CardHeader>
              <CardTitle>Movement history</CardTitle>
              <p className="text-sm text-muted-foreground">
                Most recent first · last 200 movements
              </p>
            </CardHeader>
            <CardContent className="p-0">
              {movements.length === 0 ? (
                <EmptyState
                  className="border-0 shadow-none"
                  icon={<History />}
                  title="No movements recorded yet"
                  description="Stock movements will appear here once purchases, sales, or adjustments are recorded."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Unit cost</TableHead>
                      <TableHead>Ref</TableHead>
                      <TableHead>Note</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {movements.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {DATE_FMT.format(m.createdAt)}
                        </TableCell>
                        <TableCell>{kindBadge(m.kind)}</TableCell>
                        <TableCell
                          className={`text-right font-mono text-xs font-medium tabular-nums ${
                            m.qty < 0
                              ? 'text-destructive'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {m.qty > 0 ? '+' : ''}
                          {NUM_FMT.format(m.qty)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {m.unitCost != null ? `₹${m.unitCost.toFixed(2)}` : '—'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {m.refType ? <span className="font-mono">{m.refType}</span> : '—'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {m.note ?? '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
