'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createPayment } from '@/server/actions/payments';
import type { VendorRow } from '@/server/queries/vendors';
import { ArrowLeft, Save } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';

const PAYMENT_MODES = [
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
] as const;

type PaymentMode = (typeof PAYMENT_MODES)[number]['value'];

const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export interface VendorBillOption {
  id: string;
  billNumber: string;
  supplierId: string;
  supplierName: string;
  total: number;
  paidAmount: number;
  status: string;
}

interface Props {
  suppliers: Pick<VendorRow, 'id' | 'legalName' | 'tradeName'>[];
  vendorBills: VendorBillOption[];
}

export function PaymentForm({ suppliers, vendorBills }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [paymentDate, setPaymentDate] = useState(todayIso());
  const [organizationId, setOrganizationId] = useState('');
  const [grossAmount, setGrossAmount] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('bank_transfer');
  const [notes, setNotes] = useState('');
  const [vendorBillId, setVendorBillId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Bills for the selected supplier that aren't fully paid or cancelled
  const availableBills = useMemo(() => {
    if (!organizationId) return [];
    return vendorBills.filter(
      (b) => b.supplierId === organizationId && b.status !== 'paid' && b.status !== 'cancelled',
    );
  }, [organizationId, vendorBills]);

  function handleSupplierChange(newOrganizationId: string) {
    setOrganizationId(newOrganizationId);
    setVendorBillId('');
    setGrossAmount('');
  }

  function handleBillChange(billId: string) {
    setVendorBillId(billId);
    if (billId) {
      const bill = vendorBills.find((b) => b.id === billId);
      if (bill) {
        const outstanding = Math.max(0, bill.total - bill.paidAmount);
        setGrossAmount(outstanding.toFixed(2));
      }
    } else {
      setGrossAmount('');
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    startTransition(async () => {
      const result = await createPayment({
        organizationId,
        paymentDate,
        grossAmount: Number(grossAmount),
        referenceNumber: referenceNumber.trim() || undefined,
        paymentMode,
        notes: notes.trim() || undefined,
        vendorBillId: vendorBillId || undefined,
      });

      if (result.ok) {
        toast.success('Payment recorded.');
        router.push('/payments');
        router.refresh();
        return;
      }

      setFormError(result.error);
      toast.error(result.error);
    });
  }

  const selectClass =
    'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

  const selectedBill = vendorBillId ? vendorBills.find((b) => b.id === vendorBillId) : null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href="/payments">
          <ArrowLeft className="size-4" />
          Back to payments
        </Link>
      </Button>

      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Record payment</h1>
        <p className="text-sm text-muted-foreground">
          Record a vendor payment with automatic TDS deduction.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Payment details</CardTitle>
          <CardDescription>
            TDS is auto-calculated from the supplier&apos;s default section.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Supplier dropdown */}
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="supplierId">
                  Supplier <span className="text-destructive">*</span>
                </Label>
                <select
                  id="supplierId"
                  required
                  className={selectClass}
                  value={organizationId}
                  onChange={(e) => handleSupplierChange(e.target.value)}
                  disabled={isPending}
                >
                  <option value="">— Select supplier —</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.tradeName ?? s.legalName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Vendor bill dropdown (filtered by supplier) */}
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="vendorBillId">
                  Link to vendor bill{' '}
                  <span className="text-muted-foreground text-xs">
                    (optional — auto-fills amount)
                  </span>
                </Label>
                <select
                  id="vendorBillId"
                  className={selectClass}
                  value={vendorBillId}
                  onChange={(e) => handleBillChange(e.target.value)}
                  disabled={isPending || !organizationId}
                >
                  <option value="">
                    {!organizationId
                      ? '— Select a supplier first —'
                      : '— No bill linked (advance payment) —'}
                  </option>
                  {availableBills.map((b) => {
                    const outstanding = Math.max(0, b.total - b.paidAmount);
                    return (
                      <option key={b.id} value={b.id}>
                        {b.billNumber} · {INR.format(b.total)} · outstanding{' '}
                        {INR.format(outstanding)}
                        {b.status === 'partially_paid' ? ' (partial)' : ''}
                      </option>
                    );
                  })}
                </select>
                {selectedBill && (
                  <p className="text-xs text-muted-foreground font-mono">
                    Bill ID: <span className="select-all">{selectedBill.id}</span>
                  </p>
                )}
                {organizationId && availableBills.length === 0 && (
                  <p className="text-xs text-muted-foreground">No open bills for this supplier.</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="paymentDate">Payment date</Label>
                <Input
                  id="paymentDate"
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  disabled={isPending}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="paymentMode">Payment mode</Label>
                <select
                  id="paymentMode"
                  className={selectClass}
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                  disabled={isPending}
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="grossAmount">
                  Gross amount (₹) <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="grossAmount"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  required
                  placeholder="0.00"
                  value={grossAmount}
                  onChange={(e) => setGrossAmount(e.target.value)}
                  disabled={isPending}
                />
                {selectedBill && (
                  <p className="text-xs text-muted-foreground">
                    Outstanding on this bill:{' '}
                    {INR.format(Math.max(0, selectedBill.total - selectedBill.paidAmount))}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="referenceNumber">Reference number</Label>
                <Input
                  id="referenceNumber"
                  type="text"
                  placeholder="UTR / cheque no. / txn id"
                  maxLength={64}
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  disabled={isPending}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="notes">Notes</Label>
              <textarea
                id="notes"
                rows={3}
                className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                placeholder="Any internal notes about this payment"
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={isPending}
              />
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
              >
                {formError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button asChild variant="ghost" type="button">
                <Link href="/payments">Cancel</Link>
              </Button>
              <Button type="submit" disabled={isPending}>
                <Save className="size-4" />
                {isPending ? 'Saving…' : 'Save payment'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
