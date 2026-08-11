'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { createStockCount } from '@/server/actions/stock-counts';
import type { WarehouseRow } from '@/server/queries/inventory';
import { ClipboardCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';

// Themed surface + foreground so the native option popup is readable in dark
// mode (bg-transparent makes Chromium paint the dropdown light). See location-filter.
const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring [&>option]:bg-popover [&>option]:text-popover-foreground';

export function NewCountForm({ warehouses }: { warehouses: WarehouseRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [locationId, setLocationId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!locationId) return setError('Pick a location to count.');
    startTransition(async () => {
      const res = await createStockCount({ locationId, note: note || undefined });
      if (res.ok) router.push(`/inventory/counts/${res.id}`);
      else setError(res.error);
    });
  }

  if (warehouses.length === 0) {
    return (
      <Card>
        <CardContent className="p-4 text-sm text-muted-foreground">
          No locations found. Apply migration 0016 (locations) before running a count.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardCheck className="size-4 text-muted-foreground" />
          New count
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Snapshots current on-hand at the chosen location for counting.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 space-y-1 text-sm">
            <span className="text-muted-foreground">Location</span>
            <select
              className={SELECT_CLASS}
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
            >
              <option value="">— Select —</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} · {w.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex-1 space-y-1 text-sm">
            <span className="text-muted-foreground">Note (optional)</span>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Q2 stock-take"
            />
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? 'Starting…' : 'Start count'}
          </Button>
        </form>
        {error && <p className="mt-2 text-sm text-red-500">{error}</p>}
      </CardContent>
    </Card>
  );
}
