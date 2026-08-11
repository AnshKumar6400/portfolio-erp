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
import { formatINR } from '@/lib/utils';
import { getInventoryValuation } from '@/server/queries/inventory';
import { AlertTriangle, Boxes, ChevronLeft, PackageX, Wallet } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { GlassStat } from '../_components/glass-stat';
import { InventoryHero } from '../_components/inventory-hero';

export const metadata = { title: 'Inventory valuation' };

export default async function InventoryValuationPage() {
  const session = await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/dashboard'));

  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <p>No company assigned to your account. Contact the administrator.</p>
      </div>
    );
  }

  let valuation: Awaited<ReturnType<typeof getInventoryValuation>> = {
    rows: [],
    totalValue: 0,
    itemCount: 0,
    zeroStockCount: 0,
  };
  let loadError = false;
  try {
    valuation = await getInventoryValuation(orgId);
  } catch {
    loadError = true;
  }

  const { rows, totalValue, itemCount, zeroStockCount } = valuation;

  return (
    <div className="space-y-6">
      <InventoryHero
        eyebrow="Inventory"
        title="Inventory Valuation"
        description="Current stock value: on-hand quantity × moving-average unit cost, per item."
        actions={
          <Button asChild variant="secondary">
            <Link href="/inventory">
              <ChevronLeft className="size-4" />
              Back to inventory
            </Link>
          </Button>
        }
        stats={
          loadError
            ? undefined
            : [
                {
                  label: 'Total stock value',
                  value: formatINR(totalValue),
                  icon: <Wallet />,
                },
                {
                  label: 'Items tracked',
                  value: String(itemCount),
                  icon: <Boxes />,
                },
                {
                  label: 'Zero-stock items',
                  value: String(zeroStockCount),
                  tone: zeroStockCount > 0 ? 'warning' : 'default',
                  icon: <PackageX />,
                },
              ]
        }
      />

      {loadError && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>Could not load valuation. The database may not be connected.</p>
        </div>
      )}

      {!loadError && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <GlassStat
              label="Total stock value"
              value={formatINR(totalValue)}
              hint="On-hand × moving-average cost across all items."
              icon={<Wallet />}
            />
            <GlassStat
              label="Items tracked"
              value={String(itemCount)}
              hint="Items with a balance in the stock ledger."
              icon={<Boxes />}
            />
            <GlassStat
              label="Zero-stock items"
              value={String(zeroStockCount)}
              hint="Tracked items with no on-hand quantity."
              icon={<PackageX />}
            />
          </div>

          <Card>
            <CardContent className="p-0">
              {rows.length === 0 ? (
                <EmptyState
                  className="border-0 shadow-none"
                  icon={<Wallet />}
                  title="No stock movements recorded yet"
                  description="Valuation appears here once inventory has been received or adjusted into stock."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>SKU / MPN</TableHead>
                      <TableHead className="text-right">On hand</TableHead>
                      <TableHead className="text-right">Avg cost</TableHead>
                      <TableHead className="text-right">Value</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => {
                      const zero = row.onHand <= 0;
                      return (
                        <TableRow
                          key={row.itemId}
                          className={`transition-colors hover:bg-emerald-500/[0.03] ${
                            zero ? 'text-muted-foreground' : ''
                          }`}
                        >
                          <TableCell>
                            <Link
                              href={`/inventory/${row.itemId}`}
                              className="font-medium text-foreground hover:text-primary hover:underline"
                            >
                              {row.name}
                            </Link>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            <span>{row.code}</span>
                            {row.mpn && (
                              <span className="ml-2 inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground/70">
                                {row.mpn}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            <span className={zero ? '' : 'text-emerald-600 dark:text-emerald-400'}>
                              {row.onHand.toFixed(3)}
                            </span>
                            <span className="ml-1 text-xs text-muted-foreground">{row.uom}</span>
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                            {formatINR(row.avgCost)}
                          </TableCell>
                          <TableCell className="text-right font-mono font-medium tabular-nums">
                            {formatINR(row.value)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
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
