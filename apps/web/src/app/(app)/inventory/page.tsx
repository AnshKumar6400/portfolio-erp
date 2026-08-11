import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { requireRole } from '@/lib/auth';
import { PROCUREMENT_ROLES } from '@/lib/roles';
import { getLowStockItems, getStockOnHand, listWarehouses } from '@/server/queries/inventory';
import {
  AlertTriangle,
  Boxes,
  ClipboardCheck,
  PackageX,
  TrendingDown,
  Upload,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { InventoryTable } from './_InventoryTable';
import { InventoryHero } from './_components/inventory-hero';
import { LocationFilter } from './_components/location-filter';

export const metadata = { title: 'Inventory' };

const NUM = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ location?: string }>;
}) {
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

  const { location } = await searchParams;

  let rows: Awaited<ReturnType<typeof getStockOnHand>> = [];
  let warehouses: Awaited<ReturnType<typeof listWarehouses>> = [];
  let lowStock: Awaited<ReturnType<typeof getLowStockItems>> = [];
  let loadError = false;
  try {
    [rows, warehouses, lowStock] = await Promise.all([
      getStockOnHand(orgId, location || undefined),
      listWarehouses(orgId),
      getLowStockItems(orgId),
    ]);
  } catch {
    loadError = true;
  }

  const totalItems = rows.length;
  const outOfStock = rows.filter((r) => r.onHand <= 0).length;
  const inStock = totalItems - outOfStock;

  return (
    <div className="space-y-6">
      <InventoryHero
        eyebrow="Inventory"
        title="Stock on hand"
        description="Driven by inventory imports and manual adjustments."
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/inventory/counts">
                <ClipboardCheck className="size-4" />
                Counts
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/inventory/valuation">
                <Wallet className="size-4" />
                Valuation
              </Link>
            </Button>
            <Button asChild>
              <Link href="/inventory/import">
                <Upload className="size-4" />
                Import
              </Link>
            </Button>
          </>
        }
        stats={
          loadError
            ? undefined
            : [
                {
                  label: 'Tracked items',
                  value: String(totalItems),
                  icon: <Boxes />,
                },
                {
                  label: 'In stock',
                  value: String(inStock),
                  icon: <Boxes />,
                },
                {
                  label: 'Out of stock',
                  value: String(outOfStock),
                  tone: outOfStock > 0 ? 'danger' : 'default',
                  icon: <PackageX />,
                },
              ]
        }
      />

      {loadError && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>Could not load inventory. The database may not be connected.</p>
        </div>
      )}

      {lowStock.length > 0 && (
        <Card className="border-amber-200 dark:border-amber-900">
          <CardContent className="space-y-3 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
              <TrendingDown className="size-4" />
              Low stock · {lowStock.length} item{lowStock.length !== 1 ? 's' : ''} at or below
              reorder point
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {lowStock.slice(0, 9).map((it) => (
                <Link
                  key={it.itemId}
                  href={`/inventory/${it.itemId}`}
                  className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted/40"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{it.name}</span>
                    <span className="ml-1 font-mono text-xs text-muted-foreground">{it.code}</span>
                  </span>
                  <span className="shrink-0 text-xs">
                    <span className="font-semibold text-amber-700 dark:text-amber-300">
                      {NUM.format(it.onHand)}
                    </span>
                    <span className="text-muted-foreground"> / {NUM.format(it.reorderPoint)}</span>
                  </span>
                </Link>
              ))}
            </div>
            {lowStock.length > 9 && (
              <p className="text-xs text-muted-foreground">
                +{lowStock.length - 9} more below reorder point.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {warehouses.length > 0 && (
        <div className="flex items-center justify-end">
          <LocationFilter warehouses={warehouses} selected={location ?? ''} />
        </div>
      )}

      <Card>
        <CardContent className="p-0">{!loadError && <InventoryTable rows={rows} />}</CardContent>
      </Card>
    </div>
  );
}
