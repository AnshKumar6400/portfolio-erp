'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { recordStockAdjustment } from '@/server/actions/inventory';
import { SlidersHorizontal } from 'lucide-react';
import { useState, useTransition } from 'react';

interface Props {
  itemId: string;
  itemName: string;
  onClose: () => void;
}

export function AdjustmentForm({ itemId, itemName, onClose }: Props) {
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const qtyNum = Number.parseFloat(qty);
    if (Number.isNaN(qtyNum) || qtyNum === 0) {
      setError('Enter a non-zero quantity (use negative to reduce stock).');
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await recordStockAdjustment({
        itemId,
        qty: qtyNum,
        note: note.trim() || undefined,
      });
      if (result.ok) {
        onClose();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className="group relative overflow-hidden rounded-xl border border-border/70 bg-card p-5 shadow-card transition-all duration-300 hover:border-emerald-400/40 hover:shadow-pop">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent opacity-70"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-6 -top-6 size-20 rounded-full bg-emerald-400/15 blur-2xl opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        aria-hidden
      />

      <div className="relative mb-4 flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500/15 to-emerald-500/5 text-emerald-600 ring-1 ring-inset ring-emerald-500/20 [&_svg]:size-[18px] dark:text-emerald-300">
          <SlidersHorizontal />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Adjust stock
          </p>
          <p className="truncate text-sm font-semibold text-foreground">{itemName}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="relative flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor="adj-qty"
            className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground"
          >
            Qty (+ in / − out)
          </Label>
          <Input
            id="adj-qty"
            type="number"
            step="0.001"
            placeholder="e.g. 10 or -3"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="w-40 tabular-nums focus-visible:ring-emerald-400/50"
            required
            autoFocus
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor="adj-note"
            className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground"
          >
            Note (optional)
          </Label>
          <Input
            id="adj-note"
            type="text"
            placeholder="Reason for adjustment"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="max-w-sm focus-visible:ring-emerald-400/50"
          />
        </div>
        {error && (
          <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-2 pt-1">
          <Button type="submit" size="sm" disabled={isPending}>
            {isPending ? 'Saving…' : 'Save adjustment'}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
