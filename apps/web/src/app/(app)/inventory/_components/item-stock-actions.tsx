'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { setReorderPoint, transferStock } from '@/server/actions/inventory';
import type { WarehouseRow } from '@/server/queries/inventory';
import { ArrowLeftRight, Bell } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';

// Themed surface + foreground so the native option popup is readable in dark
// mode (bg-transparent makes Chromium paint the dropdown light). See location-filter.
const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring [&>option]:bg-popover [&>option]:text-popover-foreground';

export function ItemStockActions({
  itemId,
  warehouses,
  reorderPoint,
  reorderQty,
}: {
  itemId: string;
  warehouses: WarehouseRow[];
  reorderPoint: number | null;
  reorderQty: number | null;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <TransferCard itemId={itemId} warehouses={warehouses} />
      <ReorderCard itemId={itemId} reorderPoint={reorderPoint} reorderQty={reorderQty} />
    </div>
  );
}

function TransferCard({ itemId, warehouses }: { itemId: string; warehouses: WarehouseRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const q = Number(qty);
    if (!from || !to) return setMsg({ ok: false, text: 'Pick both locations.' });
    if (!(q > 0)) return setMsg({ ok: false, text: 'Quantity must be greater than 0.' });
    startTransition(async () => {
      const res = await transferStock({
        itemId,
        fromLocationId: from,
        toLocationId: to,
        qty: q,
        note: note || undefined,
      });
      if (res.ok) {
        setMsg({ ok: true, text: 'Transfer posted.' });
        setQty('');
        setNote('');
        router.refresh();
      } else {
        setMsg({ ok: false, text: res.error });
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ArrowLeftRight className="size-4 text-muted-foreground" />
          Transfer stock
        </CardTitle>
        <p className="text-sm text-muted-foreground">Move on-hand between two locations.</p>
      </CardHeader>
      <CardContent>
        {warehouses.length < 2 ? (
          <p className="text-sm text-muted-foreground">
            At least two locations are needed to transfer stock.
          </p>
        ) : (
          <form onSubmit={onSubmit} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">From</span>
                <select
                  className={SELECT_CLASS}
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                >
                  <option value="">— Source —</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} · {w.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">To</span>
                <select className={SELECT_CLASS} value={to} onChange={(e) => setTo(e.target.value)}>
                  <option value="">— Destination —</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} · {w.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <Input
              type="number"
              step="0.001"
              min="0"
              placeholder="Quantity"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
            <Input
              placeholder="Note (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            {msg && (
              <p className={`text-sm ${msg.ok ? 'text-emerald-600' : 'text-red-500'}`}>
                {msg.text}
              </p>
            )}
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? 'Transferring…' : 'Transfer'}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function ReorderCard({
  itemId,
  reorderPoint,
  reorderQty,
}: {
  itemId: string;
  reorderPoint: number | null;
  reorderQty: number | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [point, setPoint] = useState(reorderPoint != null ? String(reorderPoint) : '');
  const [qty, setQty] = useState(reorderQty != null ? String(reorderQty) : '');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function save(clear = false) {
    setMsg(null);
    startTransition(async () => {
      const res = await setReorderPoint({
        itemId,
        reorderPoint: clear || point === '' ? null : Number(point),
        reorderQty: clear || qty === '' ? null : Number(qty),
      });
      if (res.ok) {
        if (clear) {
          setPoint('');
          setQty('');
        }
        setMsg({ ok: true, text: clear ? 'Reorder tracking cleared.' : 'Saved.' });
        router.refresh();
      } else {
        setMsg({ ok: false, text: res.error });
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="size-4 text-muted-foreground" />
          Reorder point
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Flag this item as low-stock when on-hand drops to the reorder point.
        </p>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(false);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1 text-sm">
              <span className="text-muted-foreground">Reorder point</span>
              <Input
                type="number"
                step="0.001"
                min="0"
                placeholder="e.g. 50"
                value={point}
                onChange={(e) => setPoint(e.target.value)}
              />
            </div>
            <div className="space-y-1 text-sm">
              <span className="text-muted-foreground">Reorder qty</span>
              <Input
                type="number"
                step="0.001"
                min="0"
                placeholder="e.g. 200"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </div>
          </div>
          {msg && (
            <p className={`text-sm ${msg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{msg.text}</p>
          )}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? 'Saving…' : 'Save'}
            </Button>
            {(reorderPoint != null || reorderQty != null) && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => save(true)}
              >
                Clear
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
