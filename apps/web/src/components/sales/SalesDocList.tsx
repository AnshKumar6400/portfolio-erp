'use client';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { downloadCsv } from '@/lib/csv';
import { cn, formatDate, formatINR } from '@/lib/utils';
import { ArrowDown, ArrowUp, ChevronsUpDown, Download, FileText, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { type SalesDocStatus, StatusBadge } from './StatusBadge';

type SortKey = 'docNumber' | 'customerName' | 'docDate' | 'total';
type SortState = { key: SortKey; dir: 'asc' | 'desc' } | null;

function SortHead({
  label,
  sortKey,
  sort,
  setSort,
  align,
}: {
  label: string;
  sortKey: SortKey;
  sort: SortState;
  setSort: React.Dispatch<React.SetStateAction<SortState>>;
  align?: 'right';
}) {
  const active = sort?.key === sortKey;
  return (
    <TableHead className={align === 'right' ? 'text-right' : undefined}>
      <button
        type="button"
        onClick={() =>
          setSort((cur) =>
            cur?.key !== sortKey
              ? { key: sortKey, dir: 'asc' }
              : cur.dir === 'asc'
                ? { key: sortKey, dir: 'desc' }
                : null,
          )
        }
        className={cn(
          'inline-flex items-center gap-1 transition-colors hover:text-foreground',
          align === 'right' && 'flex-row-reverse',
          active && 'text-foreground',
        )}
      >
        {label}
        {active ? (
          sort?.dir === 'asc' ? (
            <ArrowUp className="size-3.5" />
          ) : (
            <ArrowDown className="size-3.5" />
          )
        ) : (
          <ChevronsUpDown className="size-3.5 opacity-40" />
        )}
      </button>
    </TableHead>
  );
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SalesDocRow {
  id: string;
  docNumber: string;
  customerName: string;
  docDate: string | Date;
  status: SalesDocStatus;
  total: number | string;
}

interface SalesDocListProps {
  rows: SalesDocRow[];
  /** Base path for row detail links, e.g. /sales/quotations */
  basePath: string;
  /** Singular doc type name used in labels, e.g. "Quotation" */
  docTypeName: string;
  /** Href for the "New" button. Omit to hide it. */
  newHref?: string;
  /** Available statuses shown in the filter dropdown */
  filterStatuses?: SalesDocStatus[];
  page?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  /**
   * Optional map of docId → paidAmount. When provided a "Due" column is shown
   * beside Total (intended for proformas/invoices only).
   */
  paidByDoc?: Map<string, number>;
}

const ALL_STATUSES: SalesDocStatus[] = [
  'draft',
  'sent',
  'accepted',
  'rejected',
  'expired',
  'advance_received',
  'submitted',
  'cancelled',
];

function prettyStatus(s: SalesDocStatus): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function SalesDocList({
  rows,
  basePath,
  docTypeName,
  newHref,
  filterStatuses = ALL_STATUSES,
  page = 1,
  totalPages = 1,
  onPageChange,
  paidByDoc,
}: SalesDocListProps) {
  const showDue = paidByDoc !== undefined;
  const router = useRouter();
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<SalesDocStatus | ''>('');
  const [sort, setSort] = React.useState<SortState>(null);

  const filtered = React.useMemo(() => {
    return rows.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return r.docNumber.toLowerCase().includes(q) || r.customerName.toLowerCase().includes(q);
    });
  }, [rows, search, statusFilter]);

  const sorted = React.useMemo(() => {
    if (!sort) return filtered;
    const dir = sort.dir === 'asc' ? 1 : -1;
    const val = (r: SalesDocRow): string | number => {
      switch (sort.key) {
        case 'docDate':
          return new Date(r.docDate).getTime();
        case 'total':
          return Number(r.total);
        case 'customerName':
          return r.customerName;
        default:
          return r.docNumber;
      }
    };
    return [...filtered].sort((a, b) => {
      const av = val(a);
      const bv = val(b);
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * dir;
    });
  }, [filtered, sort]);

  const lowerName = docTypeName.toLowerCase();

  function handleExport() {
    const headers = ['Doc No', 'Customer', 'Date', 'Status', 'Total', ...(showDue ? ['Due'] : [])];
    const body = sorted.map((r) => {
      const paid = paidByDoc?.get(r.id) ?? 0;
      const due = Math.max(0, Math.round((Number(r.total) - paid) * 100) / 100);
      return [
        r.docNumber,
        r.customerName,
        formatDate(r.docDate),
        prettyStatus(r.status),
        Number(r.total),
        ...(showDue ? [due] : []),
      ];
    });
    downloadCsv(`${lowerName.replace(/\s+/g, '-')}-export`, headers, body);
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            placeholder="Search by number or customer…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            aria-label={`Search ${docTypeName}`}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto"
          onClick={handleExport}
          disabled={sorted.length === 0}
        >
          <Download className="size-4" />
          Export CSV
        </Button>
      </div>

      {/* Status filter pills */}
      <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0" aria-label="Filter by status">
        <button
          type="button"
          onClick={() => setStatusFilter('')}
          aria-pressed={statusFilter === ''}
          className={cn(
            'rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
            statusFilter === ''
              ? 'bg-primary text-primary-foreground'
              : 'border bg-card text-muted-foreground hover:bg-accent',
          )}
        >
          All statuses
        </button>
        {filterStatuses.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter((cur) => (cur === s ? '' : s))}
            aria-pressed={statusFilter === s}
            className={cn(
              'rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
              statusFilter === s
                ? 'bg-primary text-primary-foreground'
                : 'border bg-card text-muted-foreground hover:bg-accent',
            )}
          >
            {prettyStatus(s)}
          </button>
        ))}
      </fieldset>

      {/* Table / Empty state */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title={
            search || statusFilter ? `No ${lowerName} match your filters` : `No ${lowerName} yet`
          }
          description={
            search || statusFilter
              ? 'Try clearing the search box or selecting a different status.'
              : `Create your first ${lowerName} to get started.`
          }
          action={
            newHref && !search && !statusFilter ? (
              <Button asChild className="min-h-[44px]">
                <Link href={newHref}>
                  <Plus className="size-4" />
                  New {docTypeName}
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <TableCard>
          <div className="max-h-[70vh] overflow-auto">
            <Table>
              <TableHeader sticky>
                <TableRow>
                  <SortHead label="Doc No." sortKey="docNumber" sort={sort} setSort={setSort} />
                  <SortHead label="Customer" sortKey="customerName" sort={sort} setSort={setSort} />
                  <SortHead label="Date" sortKey="docDate" sort={sort} setSort={setSort} />
                  <TableHead>Status</TableHead>
                  <SortHead
                    label="Total"
                    sortKey="total"
                    sort={sort}
                    setSort={setSort}
                    align="right"
                  />
                  {showDue && <TableHead className="text-right">Due</TableHead>}
                  <TableHead className="w-px" aria-label="Open" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((r) => {
                  const paid = paidByDoc?.get(r.id) ?? 0;
                  const rowTotal = Number(r.total);
                  const rowDue = Math.max(0, Math.round((rowTotal - paid) * 100) / 100);
                  const isPaid = rowDue <= 0;

                  return (
                    <TableRow
                      key={r.id}
                      onClick={() => router.push(`${basePath}/${r.id}`)}
                      className="cursor-pointer"
                    >
                      <TableCell>
                        <span className="font-mono font-medium text-foreground transition-colors hover:text-primary">
                          {r.docNumber}
                        </span>
                      </TableCell>
                      <TableCell className="text-foreground">{r.customerName}</TableCell>
                      <TableCell className="text-muted-foreground tabular-nums">
                        {formatDate(r.docDate)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={r.status} />
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-foreground">
                        {formatINR(r.total)}
                      </TableCell>
                      {showDue && (
                        <TableCell className="text-right tabular-nums">
                          {isPaid ? (
                            <StatusBadge status="accepted" className="ml-auto" />
                          ) : (
                            <span className="font-medium text-foreground">{formatINR(rowDue)}</span>
                          )}
                        </TableCell>
                      )}
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          asChild
                          tabIndex={-1}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Link href={`${basePath}/${r.id}`}>View</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </TableCard>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-4 text-sm">
          <span className="text-muted-foreground tabular-nums">
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => onPageChange?.(page - 1)}
              aria-label="Previous page"
              className="min-h-[44px]"
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange?.(page + 1)}
              aria-label="Next page"
              className="min-h-[44px]"
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {filtered.length > 0 && (
        <p className="text-xs text-muted-foreground tabular-nums">
          {filtered.length} {lowerName}
          {filtered.length !== rows.length ? ` (filtered from ${rows.length})` : ''}
        </p>
      )}
    </div>
  );
}
