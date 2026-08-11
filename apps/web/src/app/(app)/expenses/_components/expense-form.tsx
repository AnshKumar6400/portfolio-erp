'use client';

import {
  CASH_EXPENSE_LIMIT,
  EXPENSE_CATEGORIES,
  type ItcStatus,
  getCategory,
  isItcClaimable,
} from '@/lib/expense-categories';
import { cn } from '@/lib/utils';
import { submitExpense } from '@/server/actions/expenses';
import { AlertTriangle, Loader2, Paperclip, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';

const ITC_BADGE: Record<ItcStatus, { label: string; cls: string }> = {
  eligible: { label: 'ITC eligible', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  conditional: { label: 'ITC conditional', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  blocked: { label: 'ITC blocked', cls: 'bg-red-50 text-red-700 border-red-200' },
  none: { label: 'No GST credit', cls: 'bg-muted text-muted-foreground border-border' },
};

const FIELD =
  'h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40';

export function ExpenseForm({
  projects,
}: { projects: { id: string; code: string; name: string }[] }) {
  const router = useRouter();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);

  const [kind, setKind] = useState<'reimbursement' | 'petty_cash'>('reimbursement');
  const [category, setCategory] = useState('travel');
  const [amount, setAmount] = useState('');
  const [gstAmount, setGstAmount] = useState('');
  const [gstin, setGstin] = useState('');
  const [isTaxInvoice, setIsTaxInvoice] = useState(false);
  const [merchant, setMerchant] = useState('');
  const [description, setDescription] = useState('');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState('personal');
  const [projectId, setProjectId] = useState('');
  const [billable, setBillable] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState<string | null>(null);

  const cat = getCategory(category);
  const itc = ITC_BADGE[cat?.itc ?? 'none'];
  const claimable = useMemo(
    () => isItcClaimable({ category, isTaxInvoice, gstin, gstAmount: Number(gstAmount) || 0 }),
    [category, isTaxInvoice, gstin, gstAmount],
  );
  const cashWarning = paymentMethod === 'cash' && Number(amount) > CASH_EXPENSE_LIMIT;

  function reset() {
    setAmount('');
    setGstAmount('');
    setGstin('');
    setIsTaxInvoice(false);
    setMerchant('');
    setDescription('');
    setProjectId('');
    setBillable(false);
    setReceiptUrl(null);
    setReceiptName(null);
  }

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/attachments', { method: 'POST', body: fd });
      const data = (await res.json()) as { ok: boolean; attachmentPath?: string; error?: string };
      if (!data.ok || !data.attachmentPath) {
        toast.error(data.error ?? 'Upload failed');
        return;
      }
      setReceiptUrl(data.attachmentPath);
      setReceiptName(file.name);
      toast.success('Receipt attached');
    } catch {
      toast.error('Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Enter an amount greater than zero');
      return;
    }
    startTransition(async () => {
      try {
        await submitExpense({
          kind,
          category,
          amount: amt,
          gstAmount: Number(gstAmount) || 0,
          gstin: gstin || undefined,
          isTaxInvoice,
          merchant: merchant || undefined,
          description: description || undefined,
          expenseDate,
          paymentMethod,
          projectId: projectId || undefined,
          billable,
          reimbursable: kind === 'reimbursement',
          receiptUrl: receiptUrl || undefined,
        });
        toast.success('Expense submitted for approval');
        reset();
        setOpen(false);
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not submit expense');
      }
    });
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Plus className="size-4 text-emerald-600" />
          Add an expense
        </span>
        <span className="text-xs text-muted-foreground">
          {open ? 'Close' : 'Reimbursement or petty cash →'}
        </span>
      </button>

      {open && (
        <form onSubmit={handleSubmit} className="space-y-4 border-t border-border/70 p-4">
          {/* Kind toggle */}
          <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
            {(['reimbursement', 'petty_cash'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  setPaymentMethod(k === 'petty_cash' ? 'cash' : 'personal');
                }}
                className={cn(
                  'rounded-md px-3 py-1 text-sm font-medium transition-colors',
                  kind === k
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {k === 'reimbursement' ? 'Reimbursement' : 'Petty cash / hand bill'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Category" htmlFor={`${uid}-cat`}>
              <select
                id={`${uid}-cat`}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={FIELD}
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Amount (₹, incl. GST)" htmlFor={`${uid}-amt`}>
              <input
                id={`${uid}-amt`}
                type="number"
                min="0"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={cn(FIELD, 'text-right tabular-nums')}
                required
              />
            </Field>
            <Field label="Date" htmlFor={`${uid}-date`}>
              <input
                id={`${uid}-date`}
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className={FIELD}
              />
            </Field>
            <Field label="Merchant / vendor" htmlFor={`${uid}-merch`}>
              <input
                id={`${uid}-merch`}
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                className={FIELD}
              />
            </Field>
            <Field label="Paid via" htmlFor={`${uid}-pm`}>
              <select
                id={`${uid}-pm`}
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className={FIELD}
              >
                <option value="personal">Own pocket</option>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank transfer</option>
              </select>
            </Field>
            <Field label="Project (optional)" htmlFor={`${uid}-proj`}>
              <select
                id={`${uid}-proj`}
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className={FIELD}
              >
                <option value="">— none —</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {/* GST capture */}
          <div className="rounded-lg border border-border/70 bg-accent/30 p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                GST / input credit
              </span>
              <span
                className={cn('rounded-full border px-2 py-0.5 text-[10px] font-semibold', itc.cls)}
              >
                {itc.label}
              </span>
              {claimable && (
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  Claimable ₹{(Number(gstAmount) || 0).toLocaleString('en-IN')}
                </span>
              )}
            </div>
            {cat?.note && (
              <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">{cat.note}</p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="GST amount (₹)" htmlFor={`${uid}-gst`}>
                <input
                  id={`${uid}-gst`}
                  type="number"
                  min="0"
                  step="any"
                  value={gstAmount}
                  onChange={(e) => setGstAmount(e.target.value)}
                  className={cn(FIELD, 'text-right tabular-nums')}
                />
              </Field>
              <Field label="Supplier GSTIN" htmlFor={`${uid}-gstin`}>
                <input
                  id={`${uid}-gstin`}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="29ABCDE1234F1Z5"
                  className={cn(FIELD, 'font-mono')}
                />
              </Field>
              <label className="flex items-end gap-2 pb-1 text-sm">
                <input
                  type="checkbox"
                  checked={isTaxInvoice}
                  onChange={(e) => setIsTaxInvoice(e.target.checked)}
                  className="size-4"
                />
                <span>Proper tax invoice (not a hand bill)</span>
              </label>
            </div>
          </div>

          {cashWarning && (
            <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertTriangle className="size-3.5 shrink-0" />
              Cash expense over ₹{CASH_EXPENSE_LIMIT.toLocaleString('en-IN')} — disallowed as a
              deduction under Section 40A(3). Split or pay digitally.
            </p>
          )}

          <Field label="Note (optional)" htmlFor={`${uid}-desc`}>
            <input
              id={`${uid}-desc`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={FIELD}
            />
          </Field>

          {/* Receipt + billable + submit */}
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent">
              {uploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Paperclip className="size-4" />
              )}
              {receiptName ? 'Replace receipt' : 'Attach receipt'}
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUpload(f);
                }}
              />
            </label>
            {receiptName && (
              <span className="truncate text-xs text-muted-foreground">{receiptName}</span>
            )}
            <label className="ml-auto flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={billable}
                onChange={(e) => setBillable(e.target.checked)}
                className="size-4"
              />
              <span>Billable to client</span>
            </label>
            <button
              type="submit"
              disabled={pending || uploading}
              className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-60"
            >
              {pending && <Loader2 className="size-4 animate-spin" />}
              Submit expense
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label
        htmlFor={htmlFor}
        className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
      >
        {label}
      </label>
      {children}
    </div>
  );
}
