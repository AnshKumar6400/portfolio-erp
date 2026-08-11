'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { focusFirstInvalidField, summarizeErrors } from '@/lib/form-errors';
import { cn } from '@/lib/utils';
import { createDelivery } from '@/server/actions/deliveries';
import type { POOption, SalesDocOption } from '@/server/queries/deliveries';
import { ArrowDownLeft, ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';

type Direction = 'outbound' | 'inbound';

type LineRow = {
  description: string;
  hsnSac: string;
  qty: string;
  unit: string;
  rate: string;
};

function emptyLine(): LineRow {
  return { description: '', hsnSac: '', qty: '1', unit: 'Nos', rate: '' };
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function lineFromDoc(l: {
  description: string;
  hsnSac: string;
  qty: number;
  unit: string;
}): LineRow {
  return {
    description: l.description,
    hsnSac: l.hsnSac,
    qty: String(l.qty),
    unit: l.unit,
    rate: '',
  };
}

interface Props {
  salesDocs: SalesDocOption[];
  purchaseOrders: POOption[];
}

export default function DeliveryForm({ salesDocs, purchaseOrders }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  const [direction, setDirection] = React.useState<Direction>('outbound');
  const [refDocId, setRefDocId] = React.useState('');
  const [refDocNumber, setRefDocNumber] = React.useState('');
  const [refDocType, setRefDocType] = React.useState<'sales_doc' | 'purchase_order'>('sales_doc');
  const [toFromName, setToFromName] = React.useState('');
  const [toFromAddress, setToFromAddress] = React.useState('');
  const [docDate, setDocDate] = React.useState(todayISO());
  const [vehicleNumber, setVehicleNumber] = React.useState('');
  const [transporterName, setTransporterName] = React.useState('');
  const [eWayBillNumber, setEWayBillNumber] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [lines, setLines] = React.useState<LineRow[]>([emptyLine()]);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  function handleDirectionChange(d: Direction) {
    setDirection(d);
    setRefDocId('');
    setRefDocNumber('');
    setRefDocType(d === 'outbound' ? 'sales_doc' : 'purchase_order');
    setToFromName('');
    setToFromAddress('');
    setLines([emptyLine()]);
  }

  function handleLinkedDocChange(id: string) {
    setRefDocId(id);
    if (!id) {
      setToFromName('');
      setToFromAddress('');
      setLines([emptyLine()]);
      setRefDocNumber('');
      return;
    }

    if (direction === 'outbound') {
      const doc = salesDocs.find((d) => d.id === id);
      if (doc) {
        setRefDocNumber(doc.docNumber);
        setToFromName(doc.customerName);
        setToFromAddress(doc.customerAddress);
        setLines(doc.lines.length > 0 ? doc.lines.map(lineFromDoc) : [emptyLine()]);
      }
    } else {
      const po = purchaseOrders.find((p) => p.id === id);
      if (po) {
        setRefDocNumber(po.docNumber);
        setToFromName(po.supplierName);
        setToFromAddress(po.supplierAddress);
        setLines(po.lines.length > 0 ? po.lines.map(lineFromDoc) : [emptyLine()]);
      }
    }
  }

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
    if (!refDocId) errs.refDocId = 'Select a linked document';
    if (!docDate) errs.docDate = 'Date is required';
    if (!toFromName.trim()) errs.toFromName = 'Party name is required';
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l) continue;
      if (!l.description.trim()) errs[`line-${i}-desc`] = 'Description is required';
      if (l.hsnSac.trim().length < 4)
        errs[`line-${i}-hsn`] = 'HSN/SAC must be at least 4 characters';
      if (!(Number(l.qty) > 0)) errs[`line-${i}-qty`] = 'Qty must be > 0';
      if (!l.unit.trim()) errs[`line-${i}-unit`] = 'Unit is required';
    }
    return errs;
  }

  function onSubmit(e: React.FormEvent) {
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
      const result = await createDelivery({
        direction,
        refDocType,
        refDocId,
        refDocNumber,
        toFromName: toFromName.trim(),
        toFromAddress: toFromAddress.trim() || undefined,
        docDate,
        vehicleNumber: vehicleNumber.trim() || undefined,
        transporterName: transporterName.trim() || undefined,
        eWayBillNumber: eWayBillNumber.trim() || undefined,
        notes: notes.trim() || undefined,
        lines: lines.map((l) => ({
          description: l.description.trim(),
          hsnSac: l.hsnSac.trim(),
          qty: Number(l.qty),
          unit: l.unit.trim(),
          rate: l.rate.trim() ? Number(l.rate) : undefined,
        })),
      });

      if (!result.ok) {
        toast.error(result.error ?? 'Failed to create delivery');
        return;
      }
      toast.success('Delivery created');
      if (result.id) {
        router.push(`/deliveries/${result.id}`);
      } else {
        router.push('/deliveries');
      }
      router.refresh();
    });
  }

  const docOptions = direction === 'outbound' ? salesDocs : purchaseOrders;

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {/* Direction toggle */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Direction</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            {(['outbound', 'inbound'] as Direction[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDirectionChange(d)}
                disabled={isPending}
                className={cn(
                  'flex items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm font-medium transition-colors',
                  direction === d
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-card text-muted-foreground hover:bg-accent',
                )}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-background/60 [&_svg]:size-4">
                  {d === 'outbound' ? <ArrowUpRight /> : <ArrowDownLeft />}
                </span>
                <span>
                  <span className="block font-semibold">
                    {d === 'outbound' ? 'Outbound' : 'Inbound'}
                  </span>
                  <span className="block text-xs font-normal opacity-80">
                    {d === 'outbound' ? 'Shipping to customer' : 'Receiving from supplier'}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Document details */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Document Details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {/* Linked doc picker */}
          <div className="sm:col-span-2 space-y-1.5">
            <Label htmlFor="dc-ref-doc">
              {direction === 'outbound'
                ? 'Linked Sales Invoice / Proforma'
                : 'Linked Purchase Order'}{' '}
              <span className="text-destructive">*</span>
            </Label>
            <select
              id="dc-ref-doc"
              value={refDocId}
              onChange={(e) => handleLinkedDocChange(e.target.value)}
              disabled={isPending}
              aria-invalid={!!fieldErrors.refDocId}
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="">— Select —</option>
              {docOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.docNumber} —
                  {'customerName' in opt
                    ? ` ${opt.customerName}`
                    : ` ${(opt as POOption).supplierName}`}
                </option>
              ))}
            </select>
            {fieldErrors.refDocId && (
              <p className="text-xs text-destructive" role="alert">
                {fieldErrors.refDocId}
              </p>
            )}
          </div>

          {/* Party name */}
          <div className="space-y-1.5">
            <Label htmlFor="dc-party">
              {direction === 'outbound' ? 'Customer Name' : 'Supplier Name'}{' '}
              <span className="text-destructive">*</span>
            </Label>
            <Input
              id="dc-party"
              value={toFromName}
              onChange={(e) => setToFromName(e.target.value)}
              disabled={isPending}
              aria-invalid={!!fieldErrors.toFromName}
            />
            {fieldErrors.toFromName && (
              <p className="text-xs text-destructive" role="alert">
                {fieldErrors.toFromName}
              </p>
            )}
          </div>

          {/* Date */}
          <div className="space-y-1.5">
            <Label htmlFor="dc-date">
              Challan Date <span className="text-destructive">*</span>
            </Label>
            <Input
              id="dc-date"
              type="date"
              value={docDate}
              onChange={(e) => setDocDate(e.target.value)}
              disabled={isPending}
              aria-invalid={!!fieldErrors.docDate}
            />
            {fieldErrors.docDate && (
              <p className="text-xs text-destructive" role="alert">
                {fieldErrors.docDate}
              </p>
            )}
          </div>

          {/* Address */}
          <div className="sm:col-span-2 space-y-1.5">
            <Label htmlFor="dc-address">
              {direction === 'outbound' ? 'Delivery Address' : 'Pickup Address'}
            </Label>
            <Input
              id="dc-address"
              value={toFromAddress}
              onChange={(e) => setToFromAddress(e.target.value)}
              disabled={isPending}
              placeholder="Full address"
            />
          </div>
        </CardContent>
      </Card>

      {/* Transport details */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Transport Details (Optional)</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="dc-vehicle">Vehicle Number</Label>
            <Input
              id="dc-vehicle"
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value)}
              disabled={isPending}
              placeholder="TS09AB1234"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dc-transporter">Transporter</Label>
            <Input
              id="dc-transporter"
              value={transporterName}
              onChange={(e) => setTransporterName(e.target.value)}
              disabled={isPending}
              placeholder="Transporter name"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dc-ewb">E-Way Bill No.</Label>
            <Input
              id="dc-ewb"
              value={eWayBillNumber}
              onChange={(e) => setEWayBillNumber(e.target.value)}
              disabled={isPending}
              placeholder="EWB number"
            />
          </div>
          <div className="sm:col-span-3 space-y-1.5">
            <Label htmlFor="dc-notes">Notes</Label>
            <textarea
              id="dc-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isPending}
              placeholder="Additional instructions…"
              className={cn(
                'flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm resize-none',
                'placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                'disabled:cursor-not-allowed disabled:opacity-50',
              )}
            />
          </div>
        </CardContent>
      </Card>

      {/* Line items */}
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
                      disabled={isPending}
                      placeholder="Item or service description"
                      aria-invalid={!!fieldErrors[`line-${idx}-desc`]}
                    />
                    {fieldErrors[`line-${idx}-desc`] && (
                      <p className="text-xs text-destructive" role="alert">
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
                    />
                    {fieldErrors[`line-${idx}-hsn`] && (
                      <p className="text-xs text-destructive" role="alert">
                        {fieldErrors[`line-${idx}-hsn`]}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Qty <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      type="number"
                      min={0.001}
                      step="any"
                      value={line.qty}
                      onChange={(e) => updateLine(idx, { qty: e.target.value })}
                      disabled={isPending}
                      className="text-right"
                      aria-invalid={!!fieldErrors[`line-${idx}-qty`]}
                    />
                    {fieldErrors[`line-${idx}-qty`] && (
                      <p className="text-xs text-destructive" role="alert">
                        {fieldErrors[`line-${idx}-qty`]}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Unit <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      value={line.unit}
                      onChange={(e) => updateLine(idx, { unit: e.target.value })}
                      disabled={isPending}
                      placeholder="Nos"
                      aria-invalid={!!fieldErrors[`line-${idx}-unit`]}
                    />
                    {fieldErrors[`line-${idx}-unit`] && (
                      <p className="text-xs text-destructive" role="alert">
                        {fieldErrors[`line-${idx}-unit`]}
                      </p>
                    )}
                  </div>
                  <div className="col-span-2 space-y-1.5">
                    <Label className="text-xs">Rate (optional)</Label>
                    <Input
                      type="number"
                      min={0}
                      step="any"
                      value={line.rate}
                      onChange={(e) => updateLine(idx, { rate: e.target.value })}
                      disabled={isPending}
                      className="text-right"
                      placeholder="0.00"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push('/deliveries')}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Saving…' : 'Save delivery'}
        </Button>
      </div>
    </form>
  );
}
