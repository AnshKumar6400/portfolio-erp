'use client';

import { Badge, DataTable, type DataTableColumn } from '@/components/ui';
import Link from 'next/link';

export interface OrgRow {
  id: string;
  legalName: string;
  tradeName: string | null;
  gstin: string | null;
  isActive: boolean;
  isCustomer: boolean;
  isSupplier: boolean;
  contactCount: number;
}

function roleLabel(o: OrgRow): string {
  const parts: string[] = [];
  if (o.isCustomer) parts.push('Customer');
  if (o.isSupplier) parts.push('Vendor');
  return parts.join(' / ') || '—';
}

const columns: DataTableColumn<OrgRow>[] = [
  {
    id: 'legalName',
    header: 'Legal name',
    sortValue: (o) => o.legalName,
    cell: (o) => (
      <div>
        <div className="flex items-center gap-2">
          <Link
            href={`/organizations/${o.id}`}
            className="font-medium text-foreground transition-colors hover:text-primary"
          >
            {o.legalName}
          </Link>
          {!o.isActive && <Badge variant="secondary">Inactive</Badge>}
        </div>
        {o.tradeName && <p className="mt-0.5 text-xs text-muted-foreground">{o.tradeName}</p>}
      </div>
    ),
  },
  {
    id: 'gstin',
    header: 'GSTIN',
    sortValue: (o) => o.gstin,
    cell: (o) => <span className="font-mono text-xs text-muted-foreground">{o.gstin ?? '—'}</span>,
  },
  {
    id: 'role',
    header: 'Role',
    sortValue: roleLabel,
    exportValue: roleLabel,
    cell: (o) => (
      <div className="flex flex-wrap gap-1.5">
        {o.isCustomer && <Badge variant="info">Customer</Badge>}
        {o.isSupplier && <Badge variant="warning">Vendor</Badge>}
        {!o.isCustomer && !o.isSupplier && <span className="text-xs text-muted-foreground">—</span>}
      </div>
    ),
  },
  {
    id: 'contacts',
    header: 'Contacts',
    align: 'right',
    sortValue: (o) => o.contactCount,
    cell: (o) => <span className="tabular-nums text-muted-foreground">{o.contactCount}</span>,
  },
];

export function OrganizationsTable({ organizations }: { organizations: OrgRow[] }) {
  return (
    <DataTable
      data={organizations}
      columns={columns}
      getRowId={(o) => o.id}
      rowHref={(o) => `/organizations/${o.id}`}
      searchText={(o) => `${o.legalName} ${o.tradeName ?? ''} ${o.gstin ?? ''}`}
      searchPlaceholder="Search by name or GSTIN…"
      enableSelection
      exportFileName="organizations"
      initialSort={{ columnId: 'legalName', dir: 'asc' }}
      emptyTitle="No matching organizations"
      emptyDescription="Try a different search term."
    />
  );
}
