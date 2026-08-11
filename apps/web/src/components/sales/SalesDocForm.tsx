'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import {
  collectFormErrorMessages,
  focusFirstInvalidField,
  summarizeErrors,
} from '@/lib/form-errors';
import { cn } from '@/lib/utils';
import { zodResolver } from '@hookform/resolvers/zod';
import { stateCodeToName } from '@rapidcircuitry/gst';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { Controller, FormProvider, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { CustomerLookup, type CustomerOption } from './CustomerLookup';
import { SalesDocLineEditor } from './SalesDocLineEditor';

// ---------------------------------------------------------------------------
// Doc type discriminator
// ---------------------------------------------------------------------------
export type SalesDocType = 'quotation' | 'proforma' | 'tax_invoice';

// ---------------------------------------------------------------------------
// Zod schema
// ---------------------------------------------------------------------------
const lineSchema = z.object({
  // Optional — items are entered as free-text; itemId only links to an item master when chosen.
  itemId: z.string().optional(),
  itemName: z.string().optional(),
  description: z.string().min(1, 'Description is required'),
  hsnSac: z.string().min(1, 'HSN/SAC is required'),
  qty: z.number({ invalid_type_error: 'Qty must be a number' }).positive('Qty must be > 0'),
  unitRate: z.number({ invalid_type_error: 'Rate must be a number' }).min(0, 'Rate must be ≥ 0'),
  gstRate: z.number(),
});

const salesDocSchema = z.object({
  organizationId: z.string().min(1, 'Select an organization'),
  organizationName: z.string(),
  contactId: z.string().min(1, 'Select a contact'),
  docDate: z.string().min(1, 'Date is required'),
  validUntil: z.string().optional(),
  notes: z.string().optional(),
  lines: z.array(lineSchema).min(1, 'Add at least one line item'),
});

export type SalesDocFormValues = z.infer<typeof salesDocSchema>;

// ---------------------------------------------------------------------------
// Action result type (matches server-action contract)
// ---------------------------------------------------------------------------
type ActionResult =
  | { ok: true; id: string; docNumber: string }
  | { ok: false; fieldErrors?: Record<string, string[]>; error?: string };

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
export interface SalesDocFormProps {
  docType: SalesDocType;
  defaultValues?: Partial<SalesDocFormValues>;
  organizationOptions?: CustomerOption[];
  /** Contact options keyed by organization id */
  contactOptionsByOrg?: Record<string, Array<{ id: string; name: string }>>;
  onSave: (values: SalesDocFormValues) => Promise<ActionResult>;
  readOnly?: boolean;
  cancelPath?: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const RIBBON_LABELS: Record<SalesDocType, string> = {
  quotation: 'QUOTATION',
  proforma: 'PROFORMA INVOICE',
  tax_invoice: 'TAX INVOICE',
};

const RIBBON_CLASSES: Record<SalesDocType, string> = {
  quotation:
    'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300',
  proforma:
    'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300',
  tax_invoice:
    'bg-green-50 text-green-700 border border-green-200 dark:bg-green-950/40 dark:text-green-300',
};

const ORG_STATE_CODE = '36'; // Rapid Circuitry — Telangana

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(isoDate);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function SalesDocForm({
  docType,
  defaultValues,
  organizationOptions,
  contactOptionsByOrg = {},
  onSave,
  readOnly = false,
  cancelPath,
}: SalesDocFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = React.useState<string | null>(null);

  // Seed selectedOrg from organizationOptions when defaultValues.organizationId is pre-set (edit/detail pages).
  const [selectedOrg, setSelectedOrg] = React.useState<CustomerOption | null>(() => {
    const presetId = defaultValues?.organizationId;
    if (!presetId || !organizationOptions) return null;
    return organizationOptions.find((o) => o.id === presetId) ?? null;
  });

  const showValidUntil = docType === 'quotation' || docType === 'proforma';
  const validityDays = docType === 'proforma' ? 15 : 30;
  const today = todayISO();

  const methods = useForm<SalesDocFormValues>({
    resolver: zodResolver(salesDocSchema),
    defaultValues: {
      organizationId: '',
      organizationName: '',
      contactId: '',
      docDate: today,
      validUntil: showValidUntil ? addDays(today, validityDays) : undefined,
      notes: '',
      lines: [],
      ...defaultValues,
    },
  });

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = methods;

  // Warn before leaving with unsaved edits (covers refresh / tab close).
  useUnsavedChanges(isDirty && !isSubmitting);

  // Derive place-of-supply label from selected organization
  const organizationId = watch('organizationId');
  const placeOfSupply = React.useMemo(() => {
    if (!organizationId || !selectedOrg) return '';
    const stateCode =
      selectedOrg.placeOfSupplyStateCode ??
      (selectedOrg.gstin ? selectedOrg.gstin.slice(0, 2) : '');
    if (!stateCode) return '';
    const name = stateCodeToName(stateCode);
    return name ? `${name} (${stateCode})` : stateCode;
  }, [organizationId, selectedOrg]);

  // Intra-state flag: compare org state (36 = Telangana) to customer state
  const isIntraState = React.useMemo(() => {
    if (!selectedOrg) return true;
    const custState =
      selectedOrg.placeOfSupplyStateCode ??
      (selectedOrg.gstin ? selectedOrg.gstin.slice(0, 2) : '');
    return !custState || custState === ORG_STATE_CODE;
  }, [selectedOrg]);

  // Contact options for the currently selected organization
  const contactOptions = organizationId ? (contactOptionsByOrg[organizationId] ?? []) : [];
  const hasNoContacts = !!organizationId && contactOptions.length === 0;

  // Auto-update validUntil when docDate changes (only when not pre-filled)
  const docDate = watch('docDate');
  const isFirstRender = React.useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional — defaultValues is stable and excluded by design
  React.useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (!showValidUntil || defaultValues?.validUntil) return;
    setValue('validUntil', addDays(docDate || today, validityDays));
    // Intentionally exclude defaultValues from deps — it's stable reference
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docDate, showValidUntil, validityDays, today]);

  async function onSubmit(values: SalesDocFormValues) {
    setServerError(null);
    // Normalise empty itemId to undefined so the server's uuid().optional() check passes.
    const payload: SalesDocFormValues = {
      ...values,
      lines: values.lines.map((l) => ({ ...l, itemId: l.itemId ? l.itemId : undefined })),
    };
    const result = await onSave(payload);
    if (!result.ok) {
      const msg =
        'error' in result && result.error
          ? result.error
          : 'Save failed. Please check the fields and try again.';
      setServerError(msg);
      toast.error(msg);
      return;
    }
    const label =
      docType === 'quotation' ? 'Quotation' : docType === 'proforma' ? 'Proforma' : 'Invoice';
    toast.success(`${label} ${result.docNumber} saved.`);
    const successPath =
      docType === 'quotation'
        ? `/sales/quotations/${result.id}`
        : docType === 'proforma'
          ? `/sales/proformas/${result.id}`
          : `/sales/invoices/${result.id}`;
    router.push(successPath);
    router.refresh();
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <FormProvider {...methods}>
      <form
        onSubmit={handleSubmit(onSubmit, (formErrors) => {
          toast.error(summarizeErrors(collectFormErrorMessages(formErrors)));
          focusFirstInvalidField();
        })}
        noValidate
        className="space-y-6"
        aria-label={`${RIBBON_LABELS[docType]} form`}
      >
        {/* ── Ribbon ── */}
        <div
          className={cn(
            'rounded-md px-4 py-2 text-center text-sm font-bold tracking-widest uppercase',
            RIBBON_CLASSES[docType],
          )}
          role="note"
          aria-label={`Document type: ${RIBBON_LABELS[docType]}`}
        >
          {RIBBON_LABELS[docType]}
        </div>

        {/* ── Section 1: Header ── */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Document Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {/* Organization lookup */}
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="sdl-organization">
                Organization{' '}
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </Label>
              <Controller
                control={control}
                name="organizationId"
                render={() => (
                  <CustomerLookup
                    id="sdl-organization"
                    options={organizationOptions}
                    value={watch('organizationName')}
                    disabled={readOnly}
                    placeholder="Search organization…"
                    aria-label="Organization"
                    aria-invalid={!!errors.organizationId}
                    aria-describedby={errors.organizationId ? 'organizationId-err' : undefined}
                    onSelect={(org) => {
                      if (org) {
                        setValue('organizationId', org.id, {
                          shouldValidate: true,
                        });
                        setValue('organizationName', org.legalName);
                        setSelectedOrg(org);
                        // Reset contact when org changes
                        setValue('contactId', '');
                      } else {
                        setValue('organizationId', '');
                        setValue('organizationName', '');
                        setSelectedOrg(null);
                        setValue('contactId', '');
                      }
                    }}
                  />
                )}
              />
              {errors.organizationId && (
                <p id="organizationId-err" className="text-xs text-destructive" role="alert">
                  {errors.organizationId.message}
                </p>
              )}
            </div>

            {/* Contact picker — appears once an org is selected */}
            {organizationId && (
              <div className="sm:col-span-2 space-y-1.5">
                <Label htmlFor="sdl-contact">
                  Contact{' '}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </Label>
                {hasNoContacts ? (
                  <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                    This organization has no contacts. Add one from its page before invoicing.
                  </p>
                ) : (
                  <>
                    <select
                      id="sdl-contact"
                      disabled={readOnly}
                      aria-invalid={!!errors.contactId}
                      aria-describedby={errors.contactId ? 'contactId-err' : undefined}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                      {...register('contactId')}
                    >
                      <option value="">— Select contact —</option>
                      {contactOptions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    {errors.contactId && (
                      <p id="contactId-err" className="text-xs text-destructive" role="alert">
                        {errors.contactId.message}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Place of supply — read-only chip */}
            <div className="space-y-1.5">
              <Label id="pos-label">Place of supply</Label>
              <output
                aria-labelledby="pos-label"
                className="flex h-9 items-center rounded-md border border-input bg-muted px-3 text-sm text-muted-foreground"
              >
                {placeOfSupply || (
                  <span className="italic opacity-60">Derived from organization GSTIN</span>
                )}
              </output>
              <p className="text-xs text-muted-foreground">Auto-derived — not editable.</p>
            </div>

            {/* GST type chip */}
            <div className="space-y-1.5">
              <Label>GST type</Label>
              <div className="flex h-9 items-center">
                <Badge variant={isIntraState ? 'info' : 'secondary'}>
                  {isIntraState ? 'Intra-state (CGST + SGST)' : 'Inter-state (IGST)'}
                </Badge>
              </div>
            </div>

            {/* Document date */}
            <div className="space-y-1.5">
              <Label htmlFor="sdl-docDate">
                {docType === 'quotation'
                  ? 'Quotation date'
                  : docType === 'proforma'
                    ? 'Proforma date'
                    : 'Invoice date'}{' '}
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </Label>
              <Input
                id="sdl-docDate"
                type="date"
                disabled={readOnly}
                aria-invalid={!!errors.docDate}
                aria-describedby={errors.docDate ? 'docDate-err' : undefined}
                {...register('docDate')}
              />
              {errors.docDate && (
                <p id="docDate-err" className="text-xs text-destructive" role="alert">
                  {errors.docDate.message}
                </p>
              )}
            </div>

            {/* Valid until — quotation & proforma only */}
            {showValidUntil && (
              <div className="space-y-1.5">
                <Label htmlFor="sdl-validUntil">Valid until</Label>
                <Input
                  id="sdl-validUntil"
                  type="date"
                  disabled={readOnly}
                  aria-describedby="validUntil-hint"
                  {...register('validUntil')}
                />
                <p id="validUntil-hint" className="text-xs text-muted-foreground">
                  Default: {validityDays} days from document date.
                </p>
              </div>
            )}

            {/* Notes */}
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="sdl-notes">Notes</Label>
              <textarea
                id="sdl-notes"
                rows={3}
                disabled={readOnly}
                placeholder="Terms, conditions, or internal notes…"
                className={cn(
                  'flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm resize-none',
                  'placeholder:text-muted-foreground',
                  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  'disabled:cursor-not-allowed disabled:opacity-50',
                )}
                {...register('notes')}
              />
            </div>
          </CardContent>
        </Card>

        {/* ── Section 2: Line items ── */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Line Items</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-0 sm:px-6 sm:pb-6">
            <SalesDocLineEditor isIntraState={isIntraState} disabled={readOnly} />
            {errors.lines && !Array.isArray(errors.lines) && (
              <p className="mt-2 px-4 sm:px-0 text-xs text-destructive" role="alert">
                {errors.lines.message}
              </p>
            )}
          </CardContent>
        </Card>

        {/* ── Server error ── */}
        {serverError && (
          <p
            className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            role="alert"
            aria-live="assertive"
          >
            {serverError}
          </p>
        )}

        {/* ── Actions ── */}
        {!readOnly && (
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
            {cancelPath && (
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push(cancelPath)}
                disabled={isSubmitting}
                className="min-h-[44px]"
              >
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={isSubmitting} className="min-h-[44px]">
              {isSubmitting ? 'Saving…' : 'Save'}
            </Button>
          </div>
        )}
      </form>
    </FormProvider>
  );
}
