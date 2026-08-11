import type { VendorOption } from '@/components/shared/VendorLookup';
import { Button } from '@/components/ui/button';
import { requireRole } from '@/lib/auth';
import { PROCUREMENT_ROLES } from '@/lib/roles';
import { listVendors } from '@/server/queries/vendors';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import POForm from './_POForm';

export const metadata = { title: 'New purchase order' };

export default async function NewPurchaseOrderPage() {
  await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/purchase-orders'));

  let suppliers: VendorOption[] = [];
  let loadError = false;
  try {
    const vendors = await listVendors({ activeOnly: true });
    suppliers = vendors.map((v) => ({
      id: v.id,
      legalName: v.legalName,
      tradeName: v.tradeName,
      gstin: v.gstin,
    }));
  } catch {
    loadError = true;
  }

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href="/purchase-orders">
          <ChevronLeft className="size-4" />
          Back to purchase orders
        </Link>
      </Button>

      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">New purchase order</h1>
        <p className="text-sm text-muted-foreground">
          Create a quantity-only order. Rates are added later on the vendor bill.
        </p>
      </div>

      {loadError && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          Could not load data. Database may not be connected.
        </div>
      )}

      <POForm suppliers={suppliers} />
    </div>
  );
}
