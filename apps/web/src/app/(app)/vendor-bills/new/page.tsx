import type { VendorOption } from '@/components/shared/VendorLookup';
import { Button } from '@/components/ui/button';
import { requireRole } from '@/lib/auth';
import { PROCUREMENT_ROLES } from '@/lib/roles';
import { getPurchaseOrderById } from '@/server/queries/purchase-orders';
import { listVendors } from '@/server/queries/vendors';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { VendorBillForm, type VendorBillFormDefaults } from './_VendorBillForm';

export const metadata = { title: 'New vendor bill' };

interface PageProps {
  searchParams: Promise<{ fromPo?: string }>;
}

export default async function NewVendorBillPage({ searchParams }: PageProps) {
  await requireRole(PROCUREMENT_ROLES).catch(() => redirect('/vendor-bills'));

  const { fromPo } = await searchParams;

  let suppliers: VendorOption[] = [];
  try {
    const vendors = await listVendors({ activeOnly: true });
    suppliers = vendors.map((v) => ({
      id: v.id,
      legalName: v.legalName,
      tradeName: v.tradeName,
      gstin: v.gstin,
    }));
  } catch {
    /* silently pass empty array — form shows appropriate message */
  }

  let defaultValues: VendorBillFormDefaults | undefined;
  if (fromPo) {
    try {
      const po = await getPurchaseOrderById(fromPo);
      if (po) {
        defaultValues = {
          organizationId: po.organizationId,
          poId: po.id,
          lines: po.lines.map((l) => ({
            description: l.description,
            hsnSac: l.hsnSac,
            qty: String(l.qty),
          })),
        };
      }
    } catch {
      /* if PO load fails, fall through to blank form */
    }
  }

  const subtitle = defaultValues?.poId
    ? 'Pre-filled from purchase order — enter rates and amounts.'
    : 'Enter bill details manually. Optionally attach a reference scan.';

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href={fromPo ? `/purchase-orders/${fromPo}` : '/vendor-bills'}>
          <ChevronLeft className="size-4" />
          Back
        </Link>
      </Button>

      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">New vendor bill</h1>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>

      <VendorBillForm suppliers={suppliers} defaultValues={defaultValues} />
    </div>
  );
}
