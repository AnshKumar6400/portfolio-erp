'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { receiveBillIntoInventory } from '@/server/actions/inventory';
import type { BillReceiptComparison } from '@/server/queries/inventory';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, Boxes } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

interface Props {
  billId: string;
  comparison: BillReceiptComparison;
}

interface LineState {
  include: boolean;
  qty: string;
}

export function ReceiveInventoryModal({ billId, comparison }: Props) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [lineState, setLineState] = React.useState<LineState[]>(() =>
    comparison.lines.map((l) => ({ include: true, qty: String(l.qty) })),
  );

  // Reset editable state each time the dialog opens.
  function handleOpenChange(next: boolean) {
    if (next) {
      setLineState(comparison.lines.map((l) => ({ include: true, qty: String(l.qty) })));
      setError(null);
    }
    setOpen(next);
  }

  function patchLine(idx: number, patch: Partial<LineState>) {
    setLineState((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  }

  const selectedCount = lineState.filter((s) => s.include).length;

  async function handleReceive() {
    setError(null);

    const payloadLines = comparison.lines
      .map((l, i) => ({ line: l, state: lineState[i] }))
      .filter(({ state }) => state?.include)
      .map(({ line, state }) => ({
        itemId: line.match?.itemId,
        description: line.description,
        hsnSac: line.hsnSac,
        qty: Number(state?.qty),
        unitRate: line.unitRate,
      }));

    if (payloadLines.length === 0) {
      setError('Select at least one line to receive.');
      return;
    }
    if (payloadLines.some((l) => !Number.isFinite(l.qty) || l.qty <= 0)) {
      setError('Every selected line needs a quantity greater than 0.');
      return;
    }

    setPending(true);
    try {
      const result = await receiveBillIntoInventory({ billId, lines: payloadLines });
      if (result.ok) {
        toast.success(
          `Received ${result.received} line${result.received === 1 ? '' : 's'} into inventory.`,
        );
        setOpen(false);
        router.refresh();
      } else {
        setError(result.error);
      }
    } catch {
      setError('An unexpected error occurred. Please try again.');
    } finally {
      setPending(false);
    }
  }

  const disabled = comparison.alreadyReceived || comparison.lines.length === 0;

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled}>
          <Boxes className="size-4" />
          {comparison.alreadyReceived ? 'Received into inventory' : 'Update inventory'}
        </Button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 w-full max-w-2xl -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-card p-6 shadow-lg focus:outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          aria-describedby="receive-inv-desc"
        >
          <Dialog.Title className="text-lg font-semibold">Update inventory from bill</Dialog.Title>
          <Dialog.Description id="receive-inv-desc" className="mt-1 text-sm text-muted-foreground">
            Each bill line is matched to an inventory item by name. Confirm the quantities to add to
            stock. Lines with no match will create a new item.
          </Dialog.Description>

          {comparison.alreadyReceived ? (
            <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              This bill has already been received into inventory. Posting again is blocked to avoid
              double-counting stock.
            </div>
          ) : (
            <div className="mt-4 max-h-[55vh] overflow-y-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 border-b bg-muted/60 text-left text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">
                      <span className="sr-only">Include</span>
                    </th>
                    <th className="px-3 py-2 font-medium">Bill line</th>
                    <th className="px-3 py-2 font-medium">Inventory item</th>
                    <th className="px-3 py-2 text-right font-medium">Receive qty</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.lines.map((line, idx) => {
                    const state = lineState[idx];
                    return (
                      // biome-ignore lint/suspicious/noArrayIndexKey: positional bill lines
                      <tr key={idx} className="border-b last:border-0 align-top">
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={state?.include ?? false}
                            onChange={(e) => patchLine(idx, { include: e.target.checked })}
                            disabled={pending}
                            aria-label={`Include ${line.description}`}
                            className="mt-1 size-4"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium">{line.description}</div>
                          <div className="text-xs text-muted-foreground">
                            HSN {line.hsnSac} · {line.qty} @ {INR.format(line.unitRate)}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                            {line.match ? (
                              <div>
                                <div className="font-medium">{line.match.name}</div>
                                <div className="text-xs text-muted-foreground">
                                  <span className="font-mono">{line.match.code}</span> · on hand{' '}
                                  {line.match.onHand.toFixed(3)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                New item — will be created
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Input
                            type="number"
                            step="0.001"
                            min="0"
                            value={state?.qty ?? ''}
                            onChange={(e) => patchLine(idx, { qty: e.target.value })}
                            disabled={pending || !state?.include}
                            className="ml-auto w-24 text-right"
                            aria-label={`Receive quantity for ${line.description}`}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {error && (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {error}
            </p>
          )}

          <div className="mt-5 flex items-center justify-end gap-3">
            <Dialog.Close asChild>
              <Button type="button" variant="outline" disabled={pending}>
                Cancel
              </Button>
            </Dialog.Close>
            {!comparison.alreadyReceived && (
              <Button
                type="button"
                onClick={handleReceive}
                disabled={pending || selectedCount === 0}
              >
                {pending
                  ? 'Receiving…'
                  : `Receive ${selectedCount} line${selectedCount === 1 ? '' : 's'}`}
              </Button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
