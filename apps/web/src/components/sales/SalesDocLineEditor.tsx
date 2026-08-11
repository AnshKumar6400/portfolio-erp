'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn, formatINR } from '@/lib/utils';
import * as React from 'react';
import { Controller, useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { AIDescriptionButton } from './AIDescriptionModal';
import type { SalesDocFormValues } from './SalesDocForm';

const GST_RATES = [0, 5, 12, 18, 28] as const;

interface LineTotals {
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  lineTotal: number;
}

function computeLineTotals(
  qty: number,
  unitRate: number,
  gstRate: number,
  isIntraState: boolean,
): LineTotals {
  const taxableValue = Math.round(qty * unitRate * 100) / 100;
  const totalGstPaise = Math.round(taxableValue * gstRate);
  if (isIntraState) {
    const cgstPaise = Math.floor(totalGstPaise / 2);
    const sgstPaise = totalGstPaise - cgstPaise;
    const cgst = cgstPaise / 100;
    const sgst = sgstPaise / 100;
    return { taxableValue, cgst, sgst, igst: 0, lineTotal: taxableValue + cgst + sgst };
  }
  const igst = totalGstPaise / 100;
  return { taxableValue, cgst: 0, sgst: 0, igst, lineTotal: taxableValue + igst };
}

interface SalesDocLineEditorProps {
  isIntraState: boolean;
  disabled?: boolean;
  /** @deprecated — no longer used; kept for API compatibility */
  itemOptions?: unknown[];
}

export function SalesDocLineEditor({ isIntraState, disabled = false }: SalesDocLineEditorProps) {
  const {
    control,
    setValue,
    formState: { errors },
  } = useFormContext<SalesDocFormValues>();
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });

  function addLine() {
    append({
      itemId: '',
      itemName: '',
      description: '',
      hsnSac: '',
      qty: 1,
      unitRate: 0,
      gstRate: 18,
    });
  }

  const lines = useWatch({ control, name: 'lines' });

  const grandTotals = React.useMemo(() => {
    let subtotal = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let grandTotal = 0;
    for (const line of lines ?? []) {
      const t = computeLineTotals(
        Number(line.qty) || 0,
        Number(line.unitRate) || 0,
        Number(line.gstRate) || 0,
        isIntraState,
      );
      subtotal += t.taxableValue;
      totalCgst += t.cgst;
      totalSgst += t.sgst;
      totalIgst += t.igst;
      grandTotal += t.lineTotal;
    }
    return { subtotal, totalCgst, totalSgst, totalIgst, grandTotal };
  }, [lines, isIntraState]);

  return (
    <div className="space-y-4">
      {/* ── Desktop table ─────────────────────────────────────────────────── */}
      <div className="hidden sm:block overflow-x-auto rounded-lg border">
        <table className="min-w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-3 py-2 text-left font-medium text-muted-foreground">Description</th>
              <th className="px-3 py-2 text-left font-medium text-muted-foreground w-28">
                HSN/SAC
              </th>
              <th className="px-3 py-2 text-right font-medium text-muted-foreground w-20">Qty</th>
              <th className="px-3 py-2 text-right font-medium text-muted-foreground w-28">
                Rate (₹)
              </th>
              <th className="px-3 py-2 text-right font-medium text-muted-foreground w-20">GST %</th>
              <th className="px-3 py-2 text-right font-medium text-muted-foreground w-36">
                {isIntraState ? 'CGST + SGST' : 'IGST'}
              </th>
              <th className="px-3 py-2 text-right font-medium text-muted-foreground w-32">Total</th>
              <th className="px-3 py-2 w-8" aria-label="Remove" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-card">
            {fields.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                  No line items yet. Click "+ Add line" to begin.
                </td>
              </tr>
            )}
            {fields.map((field, idx) => {
              const line = lines?.[idx];
              const totals = computeLineTotals(
                Number(line?.qty) || 0,
                Number(line?.unitRate) || 0,
                Number(line?.gstRate) || 18,
                isIntraState,
              );
              const lineErrors = errors.lines?.[idx];

              return (
                <tr key={field.id} className="align-middle">
                  {/* Description + AI button */}
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <Controller
                        control={control}
                        name={`lines.${idx}.description`}
                        render={({ field: f }) => (
                          <Input
                            placeholder="Description"
                            disabled={disabled}
                            aria-invalid={!!lineErrors?.description}
                            className="min-w-[180px]"
                            {...f}
                          />
                        )}
                      />
                      {!disabled && (
                        <AIDescriptionButton
                          description={line?.description ?? ''}
                          onAccept={(text) =>
                            setValue(`lines.${idx}.description`, text, { shouldValidate: true })
                          }
                        />
                      )}
                    </div>
                    {lineErrors?.description && (
                      <p className="mt-0.5 text-xs text-destructive">
                        {lineErrors.description.message}
                      </p>
                    )}
                  </td>

                  {/* HSN/SAC */}
                  <td className="px-3 py-2">
                    <Controller
                      control={control}
                      name={`lines.${idx}.hsnSac`}
                      render={({ field: f }) => (
                        <Input
                          placeholder="HSN/SAC"
                          className="font-mono w-28"
                          disabled={disabled}
                          {...f}
                        />
                      )}
                    />
                    {lineErrors?.hsnSac && (
                      <p className="mt-0.5 text-xs text-destructive">{lineErrors.hsnSac.message}</p>
                    )}
                  </td>

                  {/* Qty */}
                  <td className="px-3 py-2">
                    <Controller
                      control={control}
                      name={`lines.${idx}.qty`}
                      render={({ field: f }) => (
                        <Input
                          type="number"
                          min={1}
                          step="1"
                          inputMode="numeric"
                          className="w-20 text-right"
                          disabled={disabled}
                          value={
                            Number.isFinite(Number(f.value)) ? Math.round(Number(f.value)) : ''
                          }
                          onChange={(e) =>
                            f.onChange(
                              Number.isFinite(e.target.valueAsNumber)
                                ? Math.round(e.target.valueAsNumber)
                                : '',
                            )
                          }
                          onBlur={f.onBlur}
                          name={f.name}
                        />
                      )}
                    />
                  </td>

                  {/* Rate */}
                  <td className="px-3 py-2">
                    <Controller
                      control={control}
                      name={`lines.${idx}.unitRate`}
                      render={({ field: f }) => (
                        <Input
                          type="number"
                          min={0}
                          step="1"
                          inputMode="numeric"
                          className="w-28 text-right"
                          disabled={disabled}
                          value={Number.isFinite(Number(f.value)) ? Number(f.value) : ''}
                          onChange={(e) =>
                            f.onChange(
                              Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : '',
                            )
                          }
                          onBlur={f.onBlur}
                          name={f.name}
                        />
                      )}
                    />
                  </td>

                  {/* GST % */}
                  <td className="px-3 py-2">
                    <Controller
                      control={control}
                      name={`lines.${idx}.gstRate`}
                      render={({ field: f }) => (
                        <select
                          disabled={disabled}
                          value={f.value}
                          onChange={(e) => f.onChange(Number(e.target.value))}
                          className={cn(
                            'flex h-9 w-20 rounded-md border border-input bg-input text-foreground px-2 py-1 text-sm shadow-sm',
                            'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                          )}
                        >
                          {GST_RATES.map((r) => (
                            <option key={r} value={r}>
                              {r}%
                            </option>
                          ))}
                        </select>
                      )}
                    />
                  </td>

                  {/* Tax preview */}
                  <td className="px-3 py-2 text-right tabular-nums text-muted-foreground text-xs">
                    {isIntraState ? (
                      <>
                        <div>C: {formatINR(totals.cgst)}</div>
                        <div>S: {formatINR(totals.sgst)}</div>
                      </>
                    ) : (
                      <div>I: {formatINR(totals.igst)}</div>
                    )}
                  </td>

                  {/* Line total */}
                  <td className="px-3 py-2 text-right tabular-nums font-medium">
                    {formatINR(totals.lineTotal)}
                  </td>

                  {/* Remove */}
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => remove(idx)}
                      disabled={disabled}
                      className="flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive min-h-[44px] min-w-[44px] disabled:opacity-40 disabled:pointer-events-none"
                      aria-label={`Remove row ${idx + 1}`}
                    >
                      &times;
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ── Mobile cards ──────────────────────────────────────────────────── */}
      <div className="sm:hidden space-y-3">
        {fields.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No line items yet. Tap "+ Add line".
          </p>
        )}
        {fields.map((field, idx) => {
          const line = lines?.[idx];
          const totals = computeLineTotals(
            Number(line?.qty) || 0,
            Number(line?.unitRate) || 0,
            Number(line?.gstRate) || 18,
            isIntraState,
          );

          return (
            <div key={field.id} className="rounded-lg border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Line {idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => remove(idx)}
                  disabled={disabled}
                  className="text-sm text-destructive hover:underline min-h-[44px] px-2 disabled:opacity-40"
                >
                  Remove
                </button>
              </div>

              <div className="space-y-1.5">
                <Label>Description</Label>
                <div className="flex items-center gap-1.5">
                  <Controller
                    control={control}
                    name={`lines.${idx}.description`}
                    render={({ field: f }) => (
                      <Input
                        placeholder="Description"
                        disabled={disabled}
                        className="flex-1"
                        {...f}
                      />
                    )}
                  />
                  {!disabled && (
                    <AIDescriptionButton
                      description={line?.description ?? ''}
                      onAccept={(text) =>
                        setValue(`lines.${idx}.description`, text, { shouldValidate: true })
                      }
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>HSN/SAC</Label>
                  <Controller
                    control={control}
                    name={`lines.${idx}.hsnSac`}
                    render={({ field: f }) => (
                      <Input
                        placeholder="HSN/SAC"
                        className="font-mono"
                        disabled={disabled}
                        {...f}
                      />
                    )}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Qty</Label>
                  <Controller
                    control={control}
                    name={`lines.${idx}.qty`}
                    render={({ field: f }) => (
                      <Input
                        type="number"
                        min={1}
                        step="1"
                        inputMode="numeric"
                        className="text-right"
                        disabled={disabled}
                        value={Number.isFinite(Number(f.value)) ? Math.round(Number(f.value)) : ''}
                        onChange={(e) =>
                          f.onChange(
                            Number.isFinite(e.target.valueAsNumber)
                              ? Math.round(e.target.valueAsNumber)
                              : '',
                          )
                        }
                        onBlur={f.onBlur}
                        name={f.name}
                      />
                    )}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Rate (₹)</Label>
                  <Controller
                    control={control}
                    name={`lines.${idx}.unitRate`}
                    render={({ field: f }) => (
                      <Input
                        type="number"
                        min={0}
                        step="1"
                        inputMode="numeric"
                        className="text-right"
                        disabled={disabled}
                        value={Number.isFinite(Number(f.value)) ? Number(f.value) : ''}
                        onChange={(e) =>
                          f.onChange(
                            Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : '',
                          )
                        }
                        onBlur={f.onBlur}
                        name={f.name}
                      />
                    )}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>GST %</Label>
                  <Controller
                    control={control}
                    name={`lines.${idx}.gstRate`}
                    render={({ field: f }) => (
                      <select
                        disabled={disabled}
                        value={f.value}
                        onChange={(e) => f.onChange(Number(e.target.value))}
                        className={cn(
                          'flex h-9 w-full rounded-md border border-input bg-input text-foreground px-3 py-1 text-sm shadow-sm',
                          'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                        )}
                      >
                        {GST_RATES.map((r) => (
                          <option key={r} value={r}>
                            {r}%
                          </option>
                        ))}
                      </select>
                    )}
                  />
                </div>
              </div>

              <div className="rounded bg-muted/40 px-3 py-2 text-sm space-y-0.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Taxable</span>
                  <span className="tabular-nums">{formatINR(totals.taxableValue)}</span>
                </div>
                {isIntraState ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">CGST</span>
                      <span className="tabular-nums">{formatINR(totals.cgst)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">SGST</span>
                      <span className="tabular-nums">{formatINR(totals.sgst)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">IGST</span>
                    <span className="tabular-nums">{formatINR(totals.igst)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t pt-1 font-semibold">
                  <span>Line total</span>
                  <span className="tabular-nums">{formatINR(totals.lineTotal)}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add line */}
      {!disabled && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addLine}
          className="min-h-[44px]"
        >
          + Add line
        </Button>
      )}

      {/* Grand totals */}
      {(lines?.length ?? 0) > 0 && (
        <div className="ml-auto w-full max-w-xs rounded-lg border bg-card p-4 space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="tabular-nums">{formatINR(grandTotals.subtotal)}</span>
          </div>
          {isIntraState ? (
            <>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total CGST</span>
                <span className="tabular-nums">{formatINR(grandTotals.totalCgst)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total SGST</span>
                <span className="tabular-nums">{formatINR(grandTotals.totalSgst)}</span>
              </div>
            </>
          ) : (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total IGST</span>
              <span className="tabular-nums">{formatINR(grandTotals.totalIgst)}</span>
            </div>
          )}
          <div className="flex justify-between border-t pt-1.5 font-semibold">
            <span>Grand Total</span>
            <span className="tabular-nums">{formatINR(grandTotals.grandTotal)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
