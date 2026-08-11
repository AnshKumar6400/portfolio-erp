'use client';

import { VendorLookup, type VendorOption } from '@/components/shared/VendorLookup';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { focusFirstInvalidField, summarizeErrors } from '@/lib/form-errors';
import { cn } from '@/lib/utils';
import { createVendorBill } from '@/server/actions/vendor-bills';
import type { VendorBillInput } from '@/server/schemas/vendor-bill';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface LineRow {
  description: string;
  hsnSac: string;
  qty: string;
  unitRate: string;
  gstRate: 0 | 5 | 12 | 18 | 28;
}

/** Partial defaults passed when creating a bill from a PO or importing a PDF */
export interface VendorBillFormDefaults {
  /** Pre-selected supplier organization ID (if matched) */
  organizationId?: string;
  /** PO linkage — present only when creating from a PO */
  poId?: string;
  /** Pre-filled bill number (from parsed invoice) */
  billNumber?: string;
  /** Pre-filled bill date in YYYY-MM-DD (from parsed invoice) */
  billDate?: string;
  /** Path to the uploaded PDF attachment, stored on the server */
  attachmentPath?: string;
  lines: {
    description: string;
    hsnSac: string;
    qty: string;
    unitRate?: string;
    gstRate?: 0 | 5 | 12 | 18 | 28;
  }[];
}

const GST_RATES: (0 | 5 | 12 | 18 | 28)[] = [0, 5, 12, 18, 28];

const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

function emptyLine(): LineRow {
  return { description: '', hsnSac: '', qty: '1', unitRate: '0', gstRate: 18 };
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(isoDate);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export interface VendorBillFormProps {
  suppliers: VendorOption[];
  defaultValues?: VendorBillFormDefaults;
}

export function VendorBillForm({ suppliers, defaultValues }: VendorBillFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const initialBillDate = todayISO();

  // Resolve supplier label from defaultValues.organizationId
  const defaultSupplierLabel = React.useMemo(() => {
    if (!defaultValues?.organizationId) return '';
    const found = suppliers.find((s) => s.id === defaultValues.organizationId);
    return found ? (found.tradeName ?? found.legalName) : '';
  }, [defaultValues?.organizationId, suppliers]);

  const [organizationId, setOrganizationId] = React.useState<string>(
    defaultValues?.organizationId ?? '',
  );
  const [supplierLabel, setSupplierLabel] = React.useState<string>(defaultSupplierLabel);
  const [billNumber, setBillNumber] = React.useState<string>(defaultValues?.billNumber ?? '');
  const [billDate, setBillDate] = React.useState<string>(
    defaultValues?.billDate ?? initialBillDate,
  );
  const [dueDate, setDueDate] = React.useState<string>(
    addDays(defaultValues?.billDate ?? initialBillDate, 30),
  );
  const [notes, setNotes] = React.useState<string>('');

  const [attachmentPath, setAttachmentPath] = React.useState<string | undefined>(
    defaultValues?.attachmentPath,
  );
  const [isUploading, setIsUploading] = React.useState(false);
  const [uploadName, setUploadName] = React.useState<string | null>(null);

  const initialLines: LineRow[] = React.useMemo(() => {
    if (defaultValues?.lines?.length) {
      return defaultValues.lines.map((l) => ({
        description: l.description,
        hsnSac: l.hsnSac ?? '',
        qty: l.qty,
        unitRate: l.unitRate ?? '0',
        gstRate: (l.gstRate ?? 18) as 0 | 5 | 12 | 18 | 28,
      }));
    }
    return [emptyLine()];
  }, [defaultValues]);

  const [lines, setLines] = React.useState<LineRow[]>(initialLines);

  const dueBeforeBill = React.useMemo(() => {
    if (!billDate || !dueDate) return false;
    return new Date(dueDate).getTime() < new Date(billDate).getTime();
  }, [billDate, dueDate]);

  const totals = React.useMemo(() => {
    let subtotal = 0;
    let gst = 0;
    for (const l of lines) {
      const qty = Number(l.qty);
      const rate = Number(l.unitRate);
      if (!Number.isFinite(qty) || !Number.isFinite(rate)) continue;
      const lineSubtotal = round2(qty * rate);
      subtotal += lineSubtotal;
      gst += round2((lineSubtotal * l.gstRate) / 100);
    }
    subtotal = round2(subtotal);
    gst = round2(gst);
    return { subtotal, gst, total: round2(subtotal + gst) };
  }, [lines]);

  function updateLine(idx: number, patch: Partial<LineRow>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  function addLine() {
    setLines((prev) => [...prev, emptyLine()]);
  }

  function removeLine(idx: number) {
    setLines((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)));
  }

  function lineTotal(l: LineRow): number {
    const qty = Number(l.qty);
    const rate = Number(l.unitRate);
    if (!Number.isFinite(qty) || !Number.isFinite(rate)) return 0;
    return round2(qty * rate);
  }

  async function handleReferenceUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/attachments', { method: 'POST', body: fd });
      const data = (await res.json()) as { ok: boolean; attachmentPath?: string; error?: string };
      if (!data.ok || !data.attachmentPath) {
        toast.error(data.error ?? 'Upload failed');
        return;
      }
      setAttachmentPath(data.attachmentPath);
      setUploadName(file.name);
      toast.success('Reference scan attached.');
    } catch {
      toast.error('Upload failed. Please try again.');
    } finally {
      setIsUploading(false);
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setServerError(null);

    const errs: Record<string, string> = {};
    if (!organizationId) errs.organizationId = 'Please select a supplier.';
    if (!billNumber.trim()) errs.billNumber = 'Bill number is required.';
    for (const [idx, l] of lines.entries()) {
      if (!l.description.trim()) errs[`line-${idx}-desc`] = 'Description is required.';
      if (!l.hsnSac.trim() || l.hsnSac.trim().length < 4)
        errs[`line-${idx}-hsn`] = 'HSN/SAC must be at least 4 characters.';
      const qty = Number(l.qty);
      const rate = Number(l.unitRate);
      if (!Number.isFinite(qty) || qty <= 0)
        errs[`line-${idx}-qty`] = 'Quantity must be greater than zero.';
      if (!Number.isFinite(rate) || rate <= 0)
        errs[`line-${idx}-rate`] = 'Unit rate must be greater than zero.';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length) {
      toast.error(summarizeErrors(Object.values(errs)));
      focusFirstInvalidField();
      return;
    }
    setFieldErrors({});

    if (dueBeforeBill) {
      setServerError('Due date must be on or after the bill date.');
      return;
    }

    const payload: VendorBillInput = {
      organizationId,
      billNumber: billNumber.trim(),
      billDate,
      dueDate,
      notes: notes.trim() ? notes.trim() : undefined,
      poId: defaultValues?.poId,
      attachmentPath: attachmentPath,
      lines: lines.map((l) => ({
        description: l.description.trim(),
        hsnSac: l.hsnSac.trim(),
        qty: Number(l.qty),
        unitRate: Number(l.unitRate),
        gstRate: l.gstRate,
      })),
    };

    startTransition(async () => {
      const result = await createVendorBill(payload);
      if (!result.ok) {
        setServerError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success('Vendor bill created.');
      router.push('/vendor-bills');
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {/* ── Section: Bill details ── */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Bill details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2 space-y-1.5">
            <Label htmlFor="supplier">
              Supplier{' '}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </Label>
            <VendorLookup
              id="supplier"
              options={suppliers}
              value={supplierLabel}
              disabled={isPending}
              aria-invalid={!!fieldErrors.organizationId}
              aria-describedby={fieldErrors.organizationId ? 'vb-supplier-error' : undefined}
              onSelect={(v) => {
                setOrganizationId(v?.id ?? '');
                setSupplierLabel(v ? (v.tradeName ?? v.legalName) : '');
              }}
            />
            {fieldErrors.organizationId && (
              <p id="vb-supplier-error" className="text-xs text-destructive" role="alert">
                {fieldErrors.organizationId}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="billNumber">
              Bill number{' '}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </Label>
            <Input
              id="billNumber"
              maxLength={64}
              value={billNumber}
              onChange={(e) => setBillNumber(e.target.value)}
              placeholder="e.g. INV-2026-0042"
              disabled={isPending}
              required
              aria-invalid={!!fieldErrors.billNumber}
              aria-describedby={fieldErrors.billNumber ? 'vb-billNumber-error' : undefined}
            />
            {fieldErrors.billNumber && (
              <p id="vb-billNumber-error" className="text-xs text-destructive" role="alert">
                {fieldErrors.billNumber}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="billDate">
              Bill date{' '}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </Label>
            <Input
              id="billDate"
              type="date"
              value={billDate}
              onChange={(e) => setBillDate(e.target.value)}
              disabled={isPending}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="dueDate">
              Due date{' '}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </Label>
            <Input
              id="dueDate"
              type="date"
              value={dueDate}
              min={billDate}
              onChange={(e) => setDueDate(e.target.value)}
              disabled={isPending}
              aria-invalid={dueBeforeBill}
              required
            />
            {dueBeforeBill ? (
              <p className="text-xs text-destructive" role="alert">
                Due date must be on or after the bill date.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Defaults to 30 days from the bill date.
              </p>
            )}
          </div>

          <div className="sm:col-span-2 space-y-1.5">
            <Label htmlFor="notes">Notes</Label>
            <textarea
              id="notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isPending}
              placeholder="Internal notes (optional)…"
              className={cn(
                'flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm resize-none',
                'placeholder:text-muted-foreground',
                'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                'disabled:cursor-not-allowed disabled:opacity-50',
              )}
            />
          </div>
        </CardContent>
      </Card>

      {/* ── Section: Reference scan ── */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Reference scan (optional)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            disabled={isPending || isUploading}
            onChange={handleReferenceUpload}
            className="block text-sm text-muted-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-input file:bg-background file:text-sm file:font-medium file:cursor-pointer hover:file:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
          />
          {isUploading && <p className="text-xs text-muted-foreground">Uploading…</p>}
          {attachmentPath && !isUploading && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">
              Attached: {uploadName ?? attachmentPath}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Attach the supplier invoice/scan for reference. Inventory is updated separately via
            Inventory → Import.
          </p>
        </CardContent>
      </Card>

      {/* ── Section: Line items ── */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Line items</CardTitle>
          <Button type="button" variant="outline" size="sm" onClick={addLine} disabled={isPending}>
            <Plus className="size-4" />
            Add line
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {lines.map((line, idx) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: positional
            <div key={idx} className="rounded-md border border-border bg-muted/30 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Line {idx + 1}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => removeLine(idx)}
                  disabled={isPending || lines.length === 1}
                  aria-label={`Remove line ${idx + 1}`}
                  className="h-7 w-7"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1.5">
                  <Label className="text-xs">
                    Description <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    value={line.description}
                    onChange={(e) => updateLine(idx, { description: e.target.value })}
                    placeholder="Goods or services"
                    disabled={isPending}
                    required
                    aria-invalid={!!fieldErrors[`line-${idx}-desc`]}
                    aria-describedby={
                      fieldErrors[`line-${idx}-desc`] ? `vb-line-${idx}-desc-error` : undefined
                    }
                  />
                  {fieldErrors[`line-${idx}-desc`] && (
                    <p
                      id={`vb-line-${idx}-desc-error`}
                      className="text-xs text-destructive"
                      role="alert"
                    >
                      {fieldErrors[`line-${idx}-desc`]}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    HSN/SAC <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    value={line.hsnSac}
                    onChange={(e) => updateLine(idx, { hsnSac: e.target.value })}
                    placeholder="e.g. 8542"
                    disabled={isPending}
                    required
                    aria-invalid={!!fieldErrors[`line-${idx}-hsn`]}
                    aria-describedby={
                      fieldErrors[`line-${idx}-hsn`] ? `vb-line-${idx}-hsn-error` : undefined
                    }
                  />
                  {fieldErrors[`line-${idx}-hsn`] && (
                    <p
                      id={`vb-line-${idx}-hsn-error`}
                      className="text-xs text-destructive"
                      role="alert"
                    >
                      {fieldErrors[`line-${idx}-hsn`]}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Qty <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.001"
                    min="0"
                    value={line.qty}
                    onChange={(e) => updateLine(idx, { qty: e.target.value })}
                    disabled={isPending}
                    className="text-right"
                    required
                    aria-invalid={!!fieldErrors[`line-${idx}-qty`]}
                    aria-describedby={
                      fieldErrors[`line-${idx}-qty`] ? `vb-line-${idx}-qty-error` : undefined
                    }
                  />
                  {fieldErrors[`line-${idx}-qty`] && (
                    <p
                      id={`vb-line-${idx}-qty-error`}
                      className="text-xs text-destructive"
                      role="alert"
                    >
                      {fieldErrors[`line-${idx}-qty`]}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Rate (₹) <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={line.unitRate}
                    onChange={(e) => updateLine(idx, { unitRate: e.target.value })}
                    disabled={isPending}
                    className="text-right"
                    required
                    aria-invalid={!!fieldErrors[`line-${idx}-rate`]}
                    aria-describedby={
                      fieldErrors[`line-${idx}-rate`] ? `vb-line-${idx}-rate-error` : undefined
                    }
                  />
                  {fieldErrors[`line-${idx}-rate`] && (
                    <p
                      id={`vb-line-${idx}-rate-error`}
                      className="text-xs text-destructive"
                      role="alert"
                    >
                      {fieldErrors[`line-${idx}-rate`]}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">GST %</Label>
                  <select
                    value={line.gstRate}
                    onChange={(e) =>
                      updateLine(idx, { gstRate: Number(e.target.value) as 0 | 5 | 12 | 18 | 28 })
                    }
                    disabled={isPending}
                    className={cn(
                      'flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm',
                      'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                      'disabled:cursor-not-allowed disabled:opacity-50',
                    )}
                  >
                    {GST_RATES.map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Subtotal</Label>
                  <div className="h-9 flex items-center justify-end text-sm font-medium tabular-nums px-3 rounded-md bg-muted border border-transparent">
                    {INR.format(lineTotal(line))}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* ── Totals ── */}
      <Card>
        <CardContent className="grid gap-2 pt-6 text-sm sm:grid-cols-2">
          <div className="sm:col-start-2 space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="tabular-nums">{INR.format(totals.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">GST</span>
              <span className="tabular-nums">{INR.format(totals.gst)}</span>
            </div>
            <div className="flex justify-between border-t pt-2 font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{INR.format(totals.total)}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {serverError && (
        <p
          className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          role="alert"
          aria-live="assertive"
        >
          {serverError}
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push('/vendor-bills')}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Creating…' : 'Create bill'}
        </Button>
      </div>
    </form>
  );
}
