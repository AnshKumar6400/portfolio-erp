'use client';

import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cancelStockCount, submitStockCount } from '@/server/actions/stock-counts';
import type { StockCountLineRow } from '@/server/queries/stock-counts';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';

const NUM = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });

export function CountEntryForm({
  countId,
  lines,
}: { countId: string; lines: StockCountLineRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // itemLineId -> entered string
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(lines.map((l) => [l.id, l.countedQty != null ? String(l.countedQty) : ''])),
  );

  const variances = useMemo(() => {
    const m: Record<string, number | null> = {};
    for (const l of lines) {
      const v = counts[l.id];
      m[l.id] = v === '' || v === undefined ? null : Number(v) - l.systemQty;
    }
    return m;
  }, [counts, lines]);

  const entered = lines.filter((l) => counts[l.id] !== '' && counts[l.id] !== undefined);
  const varianceCount = entered.filter((l) => (variances[l.id] ?? 0) !== 0).length;

  function submit() {
    setError(null);
    const payload = entered.map((l) => ({ id: l.id, countedQty: Number(counts[l.id]) }));
    if (payload.length === 0) return setError('Enter at least one counted quantity.');
    startTransition(async () => {
      const res = await submitStockCount({ countId, lines: payload });
      if (res.ok) router.refresh();
      else setError(res.error);
    });
  }

  function cancel() {
    setError(null);
    startTransition(async () => {
      const res = await cancelStockCount(countId);
      if (res.ok) router.push('/inventory/counts');
      else setError(res.error);
    });
  }

  return (
    <div className="space-y-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead className="text-right">System</TableHead>
            <TableHead className="text-right">Counted</TableHead>
            <TableHead className="text-right">Variance</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((l) => {
            const v = variances[l.id];
            return (
              <TableRow key={l.id}>
                <TableCell className="text-sm">
                  {l.name}
                  <span className="ml-1 font-mono text-xs text-muted-foreground">{l.code}</span>
                </TableCell>
                <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                  {NUM.format(l.systemQty)}
                </TableCell>
                <TableCell className="text-right">
                  <input
                    type="number"
                    step="0.001"
                    inputMode="decimal"
                    className="h-8 w-24 rounded-md border border-input bg-transparent px-2 py-1 text-right text-sm tabular-nums focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    value={counts[l.id] ?? ''}
                    onChange={(e) => setCounts((c) => ({ ...c, [l.id]: e.target.value }))}
                  />
                </TableCell>
                <TableCell
                  className={`text-right font-mono text-xs tabular-nums ${
                    v == null
                      ? 'text-muted-foreground'
                      : v === 0
                        ? 'text-muted-foreground'
                        : v > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-destructive'
                  }`}
                >
                  {v == null ? '—' : `${v > 0 ? '+' : ''}${NUM.format(v)}`}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {entered.length} of {lines.length} counted · {varianceCount} variance
          {varianceCount !== 1 ? 's' : ''} to post
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" disabled={pending} onClick={cancel}>
            Cancel count
          </Button>
          <Button size="sm" disabled={pending} onClick={submit}>
            {pending ? 'Submitting…' : 'Submit & post variances'}
          </Button>
        </div>
      </div>
    </div>
  );
}
