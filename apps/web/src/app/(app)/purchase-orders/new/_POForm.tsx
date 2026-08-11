'use client';

import { VendorLookup, type VendorOption } from '@/components/shared/VendorLookup';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { focusFirstInvalidField, summarizeErrors } from '@/lib/form-errors';
import { cn } from '@/lib/utils';
import { createPurchaseOrder } from '@/server/actions/purchase-orders';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

type LineRow = {
  description: string;
  hsnSac: string;
  qty: string;
};

function emptyLine(): LineRow {
  return { description: '', hsnSac: '', qty: '1' };
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface POFormProps {
  suppliers: VendorOption[];
}

export default function POForm({ suppliers }: POFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  const [organizationId, setOrganizationId] = React.useState('');
  const [supplierLabel, setSupplierLabel] = React.useState('');
  const [docDate, setDocDate] = React.useState(todayISO());
  const [expectedDeliveryDate, setExpectedDeliveryDate] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [lines, setLines] = React.useState<LineRow[]>([emptyLine()]);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  function updateLine(idx: number, patch: Partial<LineRow>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  function addLine() {
    setLines((prev) => [...prev, emptyLine()]);
  }

  function removeLine(idx: number) {
    setLines((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)));
  }

  function validate(): Record<string, string> {
    const errs: Record<string, string> = {};
    if (!organizationId) errs.organizationId = 'Select a supplier';
    if (!docDate) errs.docDate = 'Document date is required';
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l) continue;
      if (!l.description.trim()) errs[`line-${i}-desc`] = 'Description is required';
      if (l.hsnSac.trim().length < 4)
        errs[`line-${i}-hsn`] = 'HSN/SAC must be at least 4 characters';
      if (!(Number(l.qty) > 0)) errs[`line-${i}-qty`] = 'Qty must be > 0';
    }
    return errs;
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs = validate();
    setFieldErrors(errs);
    if (Object.keys(errs).length) {
      toast.error(summarizeErrors(Object.values(errs)));
      focusFirstInvalidField();
      return;
    }

    setFieldErrors({});
    startTransition(async () => {
      const result = await createPurchaseOrder({
        organizationId,
        docDate,
        expectedDeliveryDate: expectedDeliveryDate || undefined,
        notes: notes.trim() || undefined,
        lines: lines.map((l) => ({
          description: l.description.trim(),
          hsnSac: l.hsnSac.trim(),
          qty: Number(l.qty),
        })),
      });
      if (!result.ok) {
        const msg = result.error ?? 'Failed to create purchase order';
        toast.error(msg);
        return;
      }
      toast.success('Purchase order created');
      router.push('/purchase-orders');
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {/* ── Document details ── */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Document Details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2 space-y-1.5">
            <Label htmlFor="po-supplier">
              Supplier <span className="text-destructive">*</span>
            </Label>
            <VendorLookup
              id="po-supplier"
              options={suppliers}
              value={supplierLabel}
              disabled={isPending}
              aria-invalid={!!fieldErrors.organizationId}
              aria-describedby={fieldErrors.organizationId ? 'po-supplier-error' : undefined}
              onSelect={(v) => {
                setOrganizationId(v?.id ?? '');
                setSupplierLabel(v ? (v.tradeName ?? v.legalName) : '');
              }}
            />
            {fieldErrors.organizationId && (
              <p id="po-supplier-error" className="text-xs text-destructive" role="alert">
                {fieldErrors.organizationId}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="po-docDate">
              Document date <span className="text-destructive">*</span>
            </Label>
            <Input
              id="po-docDate"
              type="date"
              value={docDate}
              onChange={(e) => setDocDate(e.target.value)}
              disabled={isPending}
              aria-invalid={!!fieldErrors.docDate}
              aria-describedby={fieldErrors.docDate ? 'po-docDate-error' : undefined}
            />
            {fieldErrors.docDate && (
              <p id="po-docDate-error" className="text-xs text-destructive" role="alert">
                {fieldErrors.docDate}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="po-eta">Expected delivery</Label>
            <Input
              id="po-eta"
              type="date"
              value={expectedDeliveryDate}
              onChange={(e) => setExpectedDeliveryDate(e.target.value)}
              disabled={isPending}
            />
          </div>

          <div className="sm:col-span-2 space-y-1.5">
            <Label htmlFor="po-notes">Notes</Label>
            <textarea
              id="po-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isPending}
              placeholder="Terms, delivery instructions, internal notes…"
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

      {/* ── Line items ── */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Line Items</CardTitle>
          <Button type="button" variant="outline" size="sm" onClick={addLine} disabled={isPending}>
            <Plus className="size-4" />
            Add line
          </Button>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {lines.map((line, idx) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: positional line rows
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

                {/* Description + HSN row */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 space-y-1.5">
                    <Label className="text-xs">
                      Description <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      value={line.description}
                      onChange={(e) => updateLine(idx, { description: e.target.value })}
                      disabled={isPending}
                      placeholder="Item or service description"
                      aria-invalid={!!fieldErrors[`line-${idx}-desc`]}
                      aria-describedby={
                        fieldErrors[`line-${idx}-desc`] ? `po-line-${idx}-desc-error` : undefined
                      }
                    />
                    {fieldErrors[`line-${idx}-desc`] && (
                      <p
                        id={`po-line-${idx}-desc-error`}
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
                      disabled={isPending}
                      placeholder="8473"
                      aria-invalid={!!fieldErrors[`line-${idx}-hsn`]}
                      aria-describedby={
                        fieldErrors[`line-${idx}-hsn`] ? `po-line-${idx}-hsn-error` : undefined
                      }
                    />
                    {fieldErrors[`line-${idx}-hsn`] && (
                      <p
                        id={`po-line-${idx}-hsn-error`}
                        className="text-xs text-destructive"
                        role="alert"
                      >
                        {fieldErrors[`line-${idx}-hsn`]}
                      </p>
                    )}
                  </div>
                </div>

                {/* Qty row */}
                <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Qty <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      type="number"
                      min={1}
                      step="any"
                      value={line.qty}
                      onChange={(e) => updateLine(idx, { qty: e.target.value })}
                      disabled={isPending}
                      className="text-right"
                      aria-invalid={!!fieldErrors[`line-${idx}-qty`]}
                      aria-describedby={
                        fieldErrors[`line-${idx}-qty`] ? `po-line-${idx}-qty-error` : undefined
                      }
                    />
                    {fieldErrors[`line-${idx}-qty`] && (
                      <p
                        id={`po-line-${idx}-qty-error`}
                        className="text-xs text-destructive"
                        role="alert"
                      >
                        {fieldErrors[`line-${idx}-qty`]}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">
            Rates and amounts will be entered on the vendor bill when the invoice is received.
          </p>
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push('/purchase-orders')}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Saving…' : 'Save purchase order'}
        </Button>
      </div>
    </form>
  );
}
