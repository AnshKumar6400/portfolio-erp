'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { StockOnHandRow } from '@/server/queries/inventory';
import { Package, Search } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useMemo, useState } from 'react';
import { AdjustmentForm } from './_AdjustmentForm';

interface Props {
  rows: StockOnHandRow[];
}

export function InventoryTable({ rows }: Props) {
  const [adjustingItemId, setAdjustingItemId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.hsnSac.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const maxOnHand = useMemo(
    () => Math.max(...filtered.map((r) => Math.abs(r.onHand)), 1),
    [filtered],
  );

  if (rows.length === 0) {
    return (
      <EmptyState
        className="border-0 shadow-none"
        icon={<Package />}
        title="No stock movements recorded yet"
        description="Stock will appear here once a vendor bill with item lines has been created, or after a manual adjustment."
      />
    );
  }

  return (
    <div>
      <div className="border-b border-border p-3">
        <div className="relative max-w-sm">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, code, or HSN…"
            className="pl-8"
            aria-label="Search inventory"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">
          No items match &ldquo;{search}&rdquo;.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>HSN/SAC</TableHead>
              <TableHead className="text-right">On hand</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((row) => (
              <Fragment key={row.itemId}>
                <TableRow className="transition-colors hover:bg-emerald-500/[0.03]">
                  <TableCell className="font-mono text-xs">{row.code}</TableCell>
                  <TableCell>
                    <Link
                      href={`/inventory/${row.itemId}`}
                      className="font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {row.name}
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {row.hsnSac}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <div className="flex flex-col items-end gap-1.5">
                      {row.onHand <= 0 ? (
                        <Badge variant="destructive" className="font-mono tabular-nums">
                          {row.onHand.toFixed(3)}
                        </Badge>
                      ) : (
                        <span className="font-mono font-medium text-emerald-600 dark:text-emerald-400">
                          {row.onHand.toFixed(3)}
                        </span>
                      )}
                      <div className="h-1 w-20 overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full ${
                            row.onHand <= 0
                              ? 'bg-red-500/70'
                              : 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                          }`}
                          style={{
                            width: `${Math.max(
                              Math.round((Math.abs(row.onHand) / maxOnHand) * 100),
                              row.onHand !== 0 ? 4 : 0,
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() =>
                          setAdjustingItemId(adjustingItemId === row.itemId ? null : row.itemId)
                        }
                      >
                        {adjustingItemId === row.itemId ? 'Cancel' : 'Adjust'}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 text-xs" asChild>
                        <Link href={`/inventory/${row.itemId}`}>History</Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
                {adjustingItemId === row.itemId && (
                  <TableRow key={`${row.itemId}-form`} className="bg-muted/10 hover:bg-muted/10">
                    <TableCell colSpan={5} className="px-4 py-3">
                      <AdjustmentForm
                        itemId={row.itemId}
                        itemName={row.name}
                        onClose={() => setAdjustingItemId(null)}
                      />
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
