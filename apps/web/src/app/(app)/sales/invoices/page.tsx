import { SalesDocList } from '@/components/sales/SalesDocList';
import type { SalesDocRow } from '@/components/sales/SalesDocList';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES } from '@/lib/roles';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Tax Invoices' };

const PAGE_SIZE = 25;

interface PageProps {
  searchParams: Promise<{ page?: string; status?: string; q?: string }>;
}

export default async function InvoicesPage({ searchParams }: PageProps) {
  const session = await requireRole(MANAGER_ROLES).catch(() => redirect('/dashboard'));
  const orgId = session.user.orgId;
  if (!orgId) redirect('/dashboard');

  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? '1') || 1);

  let rows: SalesDocRow[] = [];
  let totalPages = 1;

  try {
    const { listSalesDocs } = await import('@/server/queries/sales-docs');
    const result = await listSalesDocs({
      orgId,
      type: 'tax_invoice',
      status: params.status,
      search: params.q,
      page,
      pageSize: PAGE_SIZE,
    });
    rows = result.rows.map((r) => ({
      id: r.id,
      docNumber: r.docNumber,
      customerName: (r.customerSnapshot as { legalName?: string } | null)?.legalName ?? '—',
      docDate: r.docDate,
      status: r.status as SalesDocRow['status'],
      total: r.total,
    }));
    totalPages = result.totalPages;
  } catch {
    /* queries module not yet available */
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sales"
        title="Tax Invoices"
        description="GST-compliant tax invoices with CGST/SGST or IGST breakup."
        actions={
          <Button asChild className="min-h-[44px]">
            <Link href="/sales/invoices/new">
              <Plus className="size-4" />
              New invoice
            </Link>
          </Button>
        }
      />

      <SalesDocList
        rows={rows}
        basePath="/sales/invoices"
        docTypeName="Tax Invoice"
        newHref="/sales/invoices/new"
        filterStatuses={['draft', 'submitted', 'cancelled']}
        page={page}
        totalPages={totalPages}
      />
    </div>
  );
}
