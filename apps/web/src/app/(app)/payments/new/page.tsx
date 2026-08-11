import { requireRole } from '@/lib/auth';
import { ADMIN_ROLES } from '@/lib/roles';
import { listVendorBills } from '@/server/queries/vendor-bills';
import { listVendors } from '@/server/queries/vendors';
import { redirect } from 'next/navigation';
import { PaymentForm } from './_PaymentForm';

export const metadata = { title: 'Record payment' };
export const dynamic = 'force-dynamic';

export default async function NewPaymentPage() {
  // Match createPayment's allowed roles — the page was unguarded, exposing the
  // supplier list + outstanding bills to staff who cannot record a payment.
  await requireRole(ADMIN_ROLES).catch(() => redirect('/dashboard'));

  const [suppliers, bills] = await Promise.all([
    listVendors({ activeOnly: true }),
    listVendorBills(),
  ]);

  return (
    <PaymentForm
      suppliers={suppliers.map((s) => ({
        id: s.id,
        legalName: s.legalName,
        tradeName: s.tradeName,
      }))}
      vendorBills={bills.map((b) => ({
        id: b.id,
        billNumber: b.billNumber,
        supplierId: b.organizationId,
        supplierName: b.supplierName,
        total: b.total,
        paidAmount: b.paidAmount,
        status: b.status,
      }))}
    />
  );
}
