import DeliveryForm from '@/components/deliveries/DeliveryForm';
import { Button } from '@/components/ui/button';
import { requireRole } from '@/lib/auth';
import { PROCUREMENT_ROLES } from '@/lib/roles';
import { listPOsForDelivery, listSalesDocsForDelivery } from '@/server/queries/deliveries';
import type { POOption, SalesDocOption } from '@/server/queries/deliveries';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'New delivery' };

export default async function NewDeliveryPage() {
  const session = await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/deliveries'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/deliveries');

  let salesDocs: SalesDocOption[] = [];
  let purchaseOrders: POOption[] = [];
  let loadError = false;

  try {
    [salesDocs, purchaseOrders] = await Promise.all([
      listSalesDocsForDelivery(orgId),
      listPOsForDelivery(orgId),
    ]);
  } catch {
    loadError = true;
  }

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href="/deliveries">
          <ChevronLeft className="size-4" />
          Back to deliveries
        </Link>
      </Button>

      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">New delivery</h1>
        <p className="text-sm text-muted-foreground">
          Create a delivery challan for an outbound shipment or inbound receipt.
        </p>
      </div>

      {loadError && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          Could not load data. Database may not be connected.
        </div>
      )}

      <DeliveryForm salesDocs={salesDocs} purchaseOrders={purchaseOrders} />
    </div>
  );
}
