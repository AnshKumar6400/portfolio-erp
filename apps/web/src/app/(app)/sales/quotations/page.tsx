import { SalesDocList } from '@/components/sales/SalesDocList';
import type { SalesDocRow } from '@/components/sales/SalesDocList';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { requireRole } from '@/lib/auth';
import { MANAGER_ROLES } from '@/lib/roles';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Quotations' };

const PAGE_SIZE = 25;

interface PageProps {
  searchParams: Promise<{ page?: string; status?: string; q?: string }>;
}

export default async function QuotationsPage({ searchParams }: PageProps) {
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
      type: 'quotation',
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
    /* queries module not yet available — show empty list */
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sales"
        title="Quotations"
        description="Proposals sent to customers before any commitment."
        actions={
          <Button asChild className="min-h-[44px]">
            <Link href="/sales/quotations/new">
              <Plus className="size-4" />
              New quotation
            </Link>
          </Button>
        }
      />

      <SalesDocList
        rows={rows}
        basePath="/sales/quotations"
        docTypeName="Quotation"
        newHref="/sales/quotations/new"
        filterStatuses={['draft', 'sent', 'accepted', 'rejected', 'expired']}
        page={page}
        totalPages={totalPages}
      />
    </div>
  );
}
