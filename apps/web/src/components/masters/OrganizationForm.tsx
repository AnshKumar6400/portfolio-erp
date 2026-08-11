'use client';

import { AddressFields } from '@/components/masters/AddressFields';
import { GSTINInput } from '@/components/shared/GSTINInput';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  collectFormErrorMessages,
  focusFirstInvalidField,
  summarizeErrors,
} from '@/lib/form-errors';
import { type OrganizationInput, organizationInputSchema } from '@/server/schemas/organization';
import { zodResolver } from '@hookform/resolvers/zod';
import { stateCodeToName, validateGstin } from '@rapidcircuitry/gst';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { type Control, Controller, FormProvider, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';

// ---------------------------------------------------------------------------
// Isolated child — useWatch here re-renders only this component, not the
// parent OrganizationForm, so typing in one field doesn't disrupt others.
// ---------------------------------------------------------------------------
function PlaceOfSupplyDisplay({ control }: { control: Control<OrganizationInput> }) {
  const gstin = (useWatch({ control, name: 'gstin' }) as string | undefined) ?? '';
  const stateCode =
    (useWatch({ control, name: 'billingAddress.stateCode' }) as string | undefined) ?? '';

  const value = (() => {
    if (gstin) {
      const r = validateGstin(gstin);
      if (r.valid) return stateCodeToName(r.parts.stateCode) ?? r.parts.stateCode;
    }
    if (stateCode) return stateCodeToName(stateCode) ?? stateCode;
    return '';
  })();

  return (
    <Input
      readOnly
      value={value}
      placeholder="Derived from GSTIN or billing state"
      className="bg-muted text-muted-foreground"
      tabIndex={-1}
      aria-label="Place of supply (auto-derived, not editable)"
    />
  );
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface OrganizationFormProps {
  defaultValues?: Partial<OrganizationInput>;
  onSave: (values: OrganizationInput) => Promise<{ ok: boolean; error?: string; id?: string }>;
  onDeactivate?: () => Promise<{ ok: boolean; error?: string }>;
  onActivate?: () => Promise<{ ok: boolean; error?: string }>;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function OrganizationForm({
  defaultValues,
  onSave,
  onDeactivate,
  onActivate,
}: OrganizationFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [sameAsBilling, setSameAsBilling] = useState(
    defaultValues?.shippingAddress?.sameAsBilling ?? true,
  );

  const methods = useForm<OrganizationInput>({
    resolver: zodResolver(organizationInputSchema),
    defaultValues: {
      legalName: '',
      tradeName: '',
      gstin: '',
      pan: '',
      isCustomer: false,
      isSupplier: false,
      creditLimit: 0,
      paymentTermsDays: 30,
      msme: false,
      udyamRegistration: '',
      defaultTdsSection: 'none',
      supplierPaymentTermsDays: 45,
      bankAccountName: '',
      bankAccountNumber: '',
      bankIfsc: '',
      notes: '',
      billingAddress: {
        line1: '',
        line2: '',
        city: '',
        stateCode: '',
        pincode: '',
        country: 'India',
      },
      shippingAddress: {
        sameAsBilling: true,
        line1: '',
        line2: '',
        city: '',
        stateCode: '',
        pincode: '',
        country: 'India',
      },
      ...defaultValues,
    },
  });

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = methods;

  // Watch flags for conditional sections (isolated child components use their
  // own useWatch calls so typing doesn't re-render this parent).
  const isCustomer = useWatch({ control, name: 'isCustomer' });
  const isSupplier = useWatch({ control, name: 'isSupplier' });

  function onSubmit(values: OrganizationInput) {
    setServerError(null);
    startTransition(async () => {
      const result = await onSave(values);
      if (!result.ok) {
        const msg =
          'error' in result && result.error
            ? result.error
            : 'Save failed. Check the fields and try again.';
        setServerError(msg);
        toast.error(msg);
        return;
      }
      toast.success('Organization saved.');
      router.push('/organizations');
    });
  }

  async function handleDeactivate() {
    if (!onDeactivate) return;
    if (
      !confirm(
        'Deactivate this organization? They will be hidden from active lists but not deleted.',
      )
    ) {
      return;
    }
    const result = await onDeactivate();
    if (result.ok) {
      toast.success('Organization deactivated.');
      router.push('/organizations');
    } else {
      const msg = result.error ?? 'Deactivation failed.';
      setServerError(msg);
      toast.error(msg);
    }
  }

  async function handleActivate() {
    if (!onActivate) return;
    const result = await onActivate();
    if (result.ok) {
      toast.success('Organization activated.');
      router.refresh();
    } else {
      const msg = result.error ?? 'Activation failed.';
      setServerError(msg);
      toast.error(msg);
    }
  }

  return (
    <FormProvider {...methods}>
      <form
        onSubmit={handleSubmit(onSubmit, (formErrors) => {
          toast.error(summarizeErrors(collectFormErrorMessages(formErrors)));
          focusFirstInvalidField();
        })}
        noValidate
        className="space-y-8"
      >
        {/* ── Section 1: Identity ── */}
        <section aria-labelledby="section-identity" className="space-y-4">
          <div className="border-b border-border pb-2">
            <h2 id="section-identity" className="text-sm font-semibold text-foreground">
              Identity
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="legalName">
                Legal name{' '}
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </Label>
              <Input
                id="legalName"
                placeholder="Caropet Technologies Private Limited"
                aria-invalid={!!errors.legalName}
                aria-describedby={errors.legalName ? 'legalName-err' : undefined}
                {...register('legalName')}
              />
              {errors.legalName && (
                <p id="legalName-err" className="text-xs text-destructive" role="alert">
                  {errors.legalName.message}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="tradeName">Trade name</Label>
              <Input
                id="tradeName"
                placeholder="RAPID CIRCUITRY (optional)"
                {...register('tradeName')}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="gstin">GSTIN</Label>
              <Controller
                control={control}
                name="gstin"
                render={({ field }) => (
                  <GSTINInput
                    id="gstin"
                    value={field.value ?? ''}
                    onValueChange={(v) => field.onChange(v)}
                    aria-describedby={errors.gstin ? 'gstin-err' : 'gstin-hint'}
                  />
                )}
              />
              {errors.gstin ? (
                <p id="gstin-err" className="text-xs text-destructive" role="alert">
                  {errors.gstin.message}
                </p>
              ) : (
                <p id="gstin-hint" className="text-xs text-muted-foreground">
                  15-char GSTIN — leave blank for unregistered / B2C customers.
                </p>
              )}
            </div>

            <div className="space-y-1">
              <Label>Place of supply</Label>
              <PlaceOfSupplyDisplay control={control} />
              <p className="text-xs text-muted-foreground">Auto-derived — not editable.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="pan">PAN</Label>
              <Input
                id="pan"
                placeholder="AABCC1234D"
                maxLength={10}
                className="font-mono uppercase"
                aria-invalid={!!errors.pan}
                aria-describedby={errors.pan ? 'pan-err' : undefined}
                {...register('pan')}
              />
              {errors.pan && (
                <p id="pan-err" className="text-xs text-destructive" role="alert">
                  {errors.pan.message}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* ── Section 2: Relationship ── */}
        <section aria-labelledby="section-relationship" className="space-y-4">
          <div className="border-b border-border pb-2">
            <h2 id="section-relationship" className="text-sm font-semibold text-foreground">
              Relationship
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-input bg-card p-3 text-sm transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-accent">
              <input
                type="checkbox"
                className="size-4 rounded border-input"
                {...register('isCustomer')}
              />
              <span>
                <span className="font-medium text-foreground">Customer</span>
                <span className="block text-xs text-muted-foreground">We sell to them</span>
              </span>
            </label>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-input bg-card p-3 text-sm transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-accent">
              <input
                type="checkbox"
                className="size-4 rounded border-input"
                {...register('isSupplier')}
              />
              <span>
                <span className="font-medium text-foreground">Vendor / Supplier</span>
                <span className="block text-xs text-muted-foreground">We buy from them</span>
              </span>
            </label>
          </div>
        </section>

        {/* ── Section 3: Address ── */}
        <section aria-labelledby="section-address" className="space-y-4">
          <div className="border-b border-border pb-2">
            <h2 id="section-address" className="text-sm font-semibold text-foreground">
              Address
            </h2>
          </div>

          <AddressFields prefix="billingAddress" legend="Billing address" />

          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={sameAsBilling}
              onChange={(e) => {
                const checked = e.target.checked;
                setSameAsBilling(checked);
                setValue('shippingAddress.sameAsBilling', checked, {
                  shouldValidate: false,
                });
              }}
              className="size-4 rounded border-input"
            />
            Shipping address same as billing
          </label>

          {!sameAsBilling && <AddressFields prefix="shippingAddress" legend="Shipping address" />}
        </section>

        {/* ── Section 4: Commercial (only when isCustomer) ── */}
        {isCustomer && (
          <section aria-labelledby="section-commercial" className="space-y-4">
            <div className="border-b border-border pb-2">
              <h2 id="section-commercial" className="text-sm font-semibold text-foreground">
                Commercial (Customer Terms)
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="creditLimit">Credit limit (₹)</Label>
                <Input
                  id="creditLimit"
                  type="number"
                  min={0}
                  step={1000}
                  inputMode="numeric"
                  placeholder="0"
                  aria-invalid={!!errors.creditLimit}
                  aria-describedby={errors.creditLimit ? 'creditLimit-err' : undefined}
                  {...register('creditLimit', { valueAsNumber: true })}
                />
                {errors.creditLimit && (
                  <p id="creditLimit-err" className="text-xs text-destructive" role="alert">
                    {errors.creditLimit.message}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="paymentTermsDays">Payment terms (days)</Label>
                <Input
                  id="paymentTermsDays"
                  type="number"
                  min={0}
                  max={365}
                  inputMode="numeric"
                  placeholder="30"
                  aria-invalid={!!errors.paymentTermsDays}
                  aria-describedby={errors.paymentTermsDays ? 'paymentTermsDays-err' : undefined}
                  {...register('paymentTermsDays', { valueAsNumber: true })}
                />
                {errors.paymentTermsDays && (
                  <p id="paymentTermsDays-err" className="text-xs text-destructive" role="alert">
                    {errors.paymentTermsDays.message}
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ── Section 5: Vendor terms (only when isSupplier) ── */}
        {isSupplier && (
          <section aria-labelledby="section-vendor-terms" className="space-y-4">
            <div className="border-b border-border pb-2">
              <h2 id="section-vendor-terms" className="text-sm font-semibold text-foreground">
                Vendor Terms
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="col-span-full space-y-1">
                <label className="flex w-fit cursor-pointer items-center gap-3 rounded-lg border border-input bg-card p-3 text-sm transition-colors hover:bg-accent has-[:checked]:border-primary has-[:checked]:bg-accent">
                  <input
                    type="checkbox"
                    className="size-4 rounded border-input"
                    {...register('msme')}
                  />
                  <span className="font-medium text-foreground">MSME registered</span>
                </label>
              </div>
              <div className="space-y-1">
                <Label htmlFor="udyamRegistration">Udyam registration number</Label>
                <Input
                  id="udyamRegistration"
                  placeholder="UDYAM-XX-00-0000000"
                  className="font-mono"
                  {...register('udyamRegistration')}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="defaultTdsSection">Default TDS section</Label>
                <select
                  id="defaultTdsSection"
                  className="flex h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm shadow-sm transition-[color,box-shadow,border-color] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50"
                  aria-invalid={!!errors.defaultTdsSection}
                  {...register('defaultTdsSection')}
                >
                  <option value="none">None</option>
                  <option value="194C">194C — Contractor</option>
                  <option value="194J">194J — Professional / Technical</option>
                  <option value="194Q">194Q — Purchase of goods</option>
                  <option value="194I">194I — Rent</option>
                  <option value="194H">194H — Commission / Brokerage</option>
                  <option value="194O">194O — E-commerce</option>
                </select>
                {errors.defaultTdsSection && (
                  <p className="text-xs text-destructive" role="alert">
                    {errors.defaultTdsSection.message}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="supplierPaymentTermsDays">Supplier payment terms (days)</Label>
                <Input
                  id="supplierPaymentTermsDays"
                  type="number"
                  min={0}
                  max={365}
                  inputMode="numeric"
                  placeholder="45"
                  aria-invalid={!!errors.supplierPaymentTermsDays}
                  aria-describedby={
                    errors.supplierPaymentTermsDays ? 'supplierPaymentTermsDays-err' : undefined
                  }
                  {...register('supplierPaymentTermsDays', { valueAsNumber: true })}
                />
                {errors.supplierPaymentTermsDays && (
                  <p
                    id="supplierPaymentTermsDays-err"
                    className="text-xs text-destructive"
                    role="alert"
                  >
                    {errors.supplierPaymentTermsDays.message}
                  </p>
                )}
              </div>
            </div>

            <fieldset className="space-y-4 rounded-lg border border-border bg-muted/30 p-4">
              <legend className="px-1 text-sm font-medium text-foreground">Bank details</legend>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="bankAccountName">Account name</Label>
                  <Input
                    id="bankAccountName"
                    placeholder="Name on bank account"
                    {...register('bankAccountName')}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bankAccountNumber">Account number</Label>
                  <Input
                    id="bankAccountNumber"
                    placeholder="Account number"
                    className="font-mono"
                    inputMode="numeric"
                    {...register('bankAccountNumber')}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="bankIfsc">IFSC code</Label>
                  <Input
                    id="bankIfsc"
                    placeholder="HDFC0001234"
                    maxLength={11}
                    className="font-mono uppercase"
                    {...register('bankIfsc')}
                  />
                </div>
              </div>
            </fieldset>
          </section>
        )}

        {/* ── Section 6: Notes ── */}
        <section aria-labelledby="section-notes" className="space-y-4">
          <div className="border-b border-border pb-2">
            <h2 id="section-notes" className="text-sm font-semibold text-foreground">
              Notes
            </h2>
          </div>
          <div className="space-y-1">
            <Label htmlFor="notes">Internal notes</Label>
            <textarea
              id="notes"
              rows={3}
              placeholder="Any internal notes about this organization…"
              className="flex w-full rounded-md border border-input bg-card px-3 py-2 text-sm shadow-sm transition-[color,box-shadow,border-color] placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50"
              {...register('notes')}
            />
          </div>
        </section>

        {/* ── Server error banner ── */}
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
        <div className="flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {onDeactivate && (
              <Button
                type="button"
                variant="destructive"
                onClick={handleDeactivate}
                disabled={isPending}
              >
                Deactivate organization
              </Button>
            )}
            {onActivate && (
              <Button type="button" variant="outline" onClick={handleActivate} disabled={isPending}>
                Activate organization
              </Button>
            )}
          </div>

          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push('/organizations')}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Saving…' : 'Save organization'}
            </Button>
          </div>
        </div>
      </form>
    </FormProvider>
  );
}
