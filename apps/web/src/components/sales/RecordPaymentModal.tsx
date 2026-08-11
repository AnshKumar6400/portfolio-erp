'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import * as Dialog from '@radix-ui/react-dialog';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RecordPaymentInput {
  amount: number;
  paymentDate: string;
  method?: string;
  reference?: string;
}

export type RecordPaymentResult =
  | { ok: true; paid: number; due: number }
  | { ok: false; error: string };

interface RecordPaymentModalProps {
  /** Amount currently due (total − paidAmount). Default for amount field; also max. */
  due: number;
  /** Called on form submit. Must return { ok, due?, error? } */
  onRecord: (input: RecordPaymentInput) => Promise<RecordPaymentResult>;
  /** Trigger button label (default: "Record Payment") */
  triggerLabel?: string;
}

// ---------------------------------------------------------------------------
// Helper: today as YYYY-MM-DD
// ---------------------------------------------------------------------------
function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// RecordPaymentModal
// ---------------------------------------------------------------------------

export function RecordPaymentModal({
  due,
  onRecord,
  triggerLabel = 'Record Payment',
}: RecordPaymentModalProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Controlled form state
  const [amount, setAmount] = React.useState(String(due > 0 ? due : ''));
  const [paymentDate, setPaymentDate] = React.useState(todayISO());
  const [method, setMethod] = React.useState('bank_transfer');
  const [reference, setReference] = React.useState('');

  // Reset form when dialog opens
  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setAmount(String(due > 0 ? due : ''));
      setPaymentDate(todayISO());
      setMethod('bank_transfer');
      setReference('');
      setError(null);
    }
    setOpen(nextOpen);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number.parseFloat(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid amount greater than 0.');
      return;
    }
    if (parsedAmount > due + 0.001) {
      setError(
        `Amount cannot exceed the amount due (${due.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })}).`,
      );
      return;
    }
    if (!paymentDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
      setError('Enter a valid payment date.');
      return;
    }

    setPending(true);
    try {
      const result = await onRecord({
        amount: parsedAmount,
        paymentDate,
        method: method || undefined,
        reference: reference.trim() || undefined,
      });

      if (result.ok) {
        toast.success('Payment recorded successfully.');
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

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <Button type="button" variant="default" size="sm" className="min-h-[44px]">
          {triggerLabel}
        </Button>
      </Dialog.Trigger>

      <Dialog.Portal>
        {/* Overlay */}
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />

        {/* Content */}
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-card p-6 shadow-lg focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]"
          aria-describedby="record-payment-desc"
        >
          <Dialog.Title className="text-lg font-semibold">Record Payment</Dialog.Title>
          <Dialog.Description
            id="record-payment-desc"
            className="mt-1 text-sm text-muted-foreground"
          >
            Record an advance or full payment against this proforma invoice.
          </Dialog.Description>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {/* Amount */}
            <div className="space-y-1.5">
              <Label htmlFor="rp-amount">Amount (₹)</Label>
              <Input
                id="rp-amount"
                type="number"
                min={0.01}
                max={due}
                step={0.01}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={`Max: ${due.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`}
                required
                disabled={pending}
              />
              <p className="text-xs text-muted-foreground">
                Amount due:{' '}
                {due.toLocaleString('en-IN', {
                  style: 'currency',
                  currency: 'INR',
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>

            {/* Payment Date */}
            <div className="space-y-1.5">
              <Label htmlFor="rp-date">Payment Date</Label>
              <Input
                id="rp-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
                disabled={pending}
              />
            </div>

            {/* Method */}
            <div className="space-y-1.5">
              <Label htmlFor="rp-method">Payment Method</Label>
              <select
                id="rp-method"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                disabled={pending}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="bank_transfer">Bank Transfer</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="cash">Cash</option>
                <option value="other">Other</option>
              </select>
            </div>

            {/* Reference */}
            <div className="space-y-1.5">
              <Label htmlFor="rp-reference">Reference / UTR (optional)</Label>
              <Input
                id="rp-reference"
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="UTR, cheque number, etc."
                disabled={pending}
              />
            </div>

            {/* Inline error */}
            {error && (
              <p
                className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
                aria-live="assertive"
              >
                {error}
              </p>
            )}

            {/* Footer actions */}
            <div className="flex justify-end gap-2 pt-2">
              <Dialog.Close asChild>
                <Button type="button" variant="outline" size="sm" disabled={pending}>
                  Cancel
                </Button>
              </Dialog.Close>
              <Button type="submit" size="sm" disabled={pending} className="min-w-[120px]">
                {pending ? 'Recording…' : 'Record Payment'}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
