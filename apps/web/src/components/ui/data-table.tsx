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
import { cn } from '@/lib/utils';
import { Checkbox } from '@rapidcircuitry/ui';
import { ArrowDown, ArrowUp, ChevronsUpDown, Download, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, useMemo, useState } from 'react';

type SortDir = 'asc' | 'desc';

export interface DataTableColumn<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Provide to make the column sortable + give CSV a default value. */
  sortValue?: (row: T) => string | number | null;
  /** Override the CSV value (defaults to sortValue). */
  exportValue?: (row: T) => string | number | null;
  align?: 'left' | 'right' | 'center';
  className?: string;
  headerClassName?: string;
}

interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  getRowId: (row: T) => string;
  /** Returns the searchable text for a row; enables the filter box when set. */
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  /** Makes a row clickable (guards inner links/buttons/checkboxes). */
  rowHref?: (row: T) => string | undefined;
  enableSelection?: boolean;
  /** Rendered in the bulk bar when ≥1 row is selected. */
  bulkActions?: (selected: T[], clear: () => void) => ReactNode;
  /** Enables the "Export CSV" button; the file name (without extension). */
  exportFileName?: string;
  /** Extra controls rendered on the left of the toolbar (e.g. filter pills). */
  toolbar?: ReactNode;
  initialSort?: { columnId: string; dir: SortDir };
  emptyTitle?: string;
  emptyDescription?: string;
  stickyHeader?: boolean;
}

const ALIGN: Record<'left' | 'right' | 'center', string> = {
  left: 'text-left',
  right: 'text-right',
  center: 'text-center',
};

export function DataTable<T>({
  data,
  columns,
  getRowId,
  searchText,
  searchPlaceholder = 'Search…',
  rowHref,
  enableSelection = false,
  bulkActions,
  exportFileName,
  toolbar,
  initialSort,
  emptyTitle = 'Nothing here yet',
  emptyDescription,
  stickyHeader = true,
}: DataTableProps<T>) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ columnId: string; dir: SortDir } | null>(initialSort ?? null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    if (!searchText || !query.trim()) return data;
    const q = query.trim().toLowerCase();
    return data.filter((row) => searchText(row).toLowerCase().includes(q));
  }, [data, query, searchText]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const col = columns.find((c) => c.id === sort.columnId);
    if (!col?.sortValue) return filtered;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = col.sortValue?.(a);
      const bv = col.sortValue?.(b);
      if (av == null && bv == null) return 0;
      if (av == null) return 1; // nulls last
      if (bv == null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * dir;
    });
  }, [filtered, sort, columns]);

  function toggleSort(columnId: string) {
    setSort((cur) => {
      if (cur?.columnId !== columnId) return { columnId, dir: 'asc' };
      if (cur.dir === 'asc') return { columnId, dir: 'desc' };
      return null; // third click clears
    });
  }

  const clearSelection = () => setSelected(new Set());
  const selectedRows = sorted.filter((r) => selected.has(getRowId(r)));
  const allVisibleSelected = sorted.length > 0 && sorted.every((r) => selected.has(getRowId(r)));
  const someVisibleSelected = sorted.some((r) => selected.has(getRowId(r)));

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const r of sorted) next.delete(getRowId(r));
      } else {
        for (const r of sorted) next.add(getRowId(r));
      }
      return next;
    });
  }

  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exportCsv(rows: T[]) {
    if (!exportFileName) return;
    const headers = columns.map((c) => c.header);
    const body = rows.map((row) => columns.map((c) => (c.exportValue ?? c.sortValue)?.(row) ?? ''));
    downloadCsv(exportFileName, headers, body);
  }

  function onRowClick(e: React.MouseEvent, href: string | undefined) {
    if (!href) return;
    const target = e.target as HTMLElement;
    if (target.closest('a,button,input,label,[role="checkbox"]')) return;
    router.push(href);
  }

  const showToolbar = Boolean(searchText || exportFileName || toolbar);

  return (
    <div className="space-y-3">
      {showToolbar && (
        <div className="flex flex-wrap items-center gap-2">
          {toolbar}
          {searchText && (
            <div className="relative w-full sm:max-w-xs">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="pl-8"
                aria-label="Search table"
              />
            </div>
          )}
          {exportFileName && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-auto"
              onClick={() => exportCsv(sorted)}
              disabled={sorted.length === 0}
            >
              <Download className="size-4" />
              Export CSV
            </Button>
          )}
        </div>
      )}

      {enableSelection && someVisibleSelected && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-accent px-4 py-2.5 text-sm">
          <span className="font-medium text-accent-foreground">{selectedRows.length} selected</span>
          <div className="flex flex-wrap items-center gap-2">
            {bulkActions?.(selectedRows, clearSelection)}
            {exportFileName && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => exportCsv(selectedRows)}
              >
                <Download className="size-4" />
                Export selected
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={clearSelection}>
              Clear
            </Button>
          </div>
        </div>
      )}

      {sorted.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <>
          {/* Mobile: stacked cards (the inner cell links handle navigation) */}
          <div className="space-y-2.5 sm:hidden">
            {sorted.map((row) => {
              const id = getRowId(row);
              return (
                <div
                  key={id}
                  className="rounded-xl border border-border/70 bg-card p-4 shadow-card"
                  data-state={selected.has(id) ? 'selected' : undefined}
                >
                  <div className="flex items-start gap-3">
                    {enableSelection && (
                      <Checkbox
                        checked={selected.has(id)}
                        onCheckedChange={() => toggleRow(id)}
                        aria-label="Select row"
                        className="mt-0.5"
                      />
                    )}
                    <dl className="min-w-0 flex-1 space-y-1.5">
                      {columns.map((col) => (
                        <div key={col.id} className="flex items-baseline justify-between gap-3">
                          <dt className="shrink-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {col.header}
                          </dt>
                          <dd className="min-w-0 text-right text-sm">{col.cell(row)}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop: full table */}
          <TableCard className="hidden sm:block">
            <div className={cn(stickyHeader && 'max-h-[70vh] overflow-auto')}>
              <Table>
                <TableHeader sticky={stickyHeader}>
                  <TableRow>
                    {enableSelection && (
                      <TableHead className="w-10">
                        <Checkbox
                          checked={
                            allVisibleSelected
                              ? true
                              : someVisibleSelected
                                ? 'indeterminate'
                                : false
                          }
                          onCheckedChange={toggleAll}
                          aria-label="Select all"
                        />
                      </TableHead>
                    )}
                    {columns.map((col) => {
                      const active = sort?.columnId === col.id;
                      return (
                        <TableHead
                          key={col.id}
                          className={cn(col.align && ALIGN[col.align], col.headerClassName)}
                        >
                          {col.sortValue ? (
                            <button
                              type="button"
                              onClick={() => toggleSort(col.id)}
                              className={cn(
                                'inline-flex items-center gap-1 transition-colors hover:text-foreground',
                                col.align === 'right' && 'flex-row-reverse',
                                active && 'text-foreground',
                              )}
                            >
                              {col.header}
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
                          ) : (
                            col.header
                          )}
                        </TableHead>
                      );
                    })}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sorted.map((row) => {
                    const id = getRowId(row);
                    const href = rowHref?.(row);
                    return (
                      <TableRow
                        key={id}
                        onClick={(e) => onRowClick(e, href)}
                        className={cn(href && 'cursor-pointer')}
                        data-state={selected.has(id) ? 'selected' : undefined}
                      >
                        {enableSelection && (
                          <TableCell className="w-10">
                            <Checkbox
                              checked={selected.has(id)}
                              onCheckedChange={() => toggleRow(id)}
                              aria-label="Select row"
                            />
                          </TableCell>
                        )}
                        {columns.map((col) => (
                          <TableCell
                            key={col.id}
                            className={cn(col.align && ALIGN[col.align], col.className)}
                          >
                            {col.cell(row)}
                          </TableCell>
                        ))}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </TableCard>
        </>
      )}

      {searchText && filtered.length !== data.length && (
        <p className="text-xs text-muted-foreground">
          Showing {sorted.length} of {data.length}
        </p>
      )}
    </div>
  );
}
