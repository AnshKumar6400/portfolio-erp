'use client';

import { SectionForm } from '@/components/settings/SectionForm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CompanyConfig } from '@/lib/company-config';
import { resetCompanySettings, updateCompanySettings } from '@/server/actions/company-settings';
import { type DefaultsInput, defaultsSchema } from '@/server/schemas/settings';
import { zodResolver } from '@hookform/resolvers/zod';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rapidcircuitry/ui';
import { useTransition } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';

interface DefaultsFormProps {
  cfg: CompanyConfig['defaults'];
  isLocked: boolean;
}

const GST_RATES = [0, 5, 12, 18, 28] as const;

export function DefaultsForm({ cfg, isLocked }: DefaultsFormProps) {
  const [isPending, startTransition] = useTransition();
  const [isResetting, startReset] = useTransition();

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors, isDirty },
  } = useForm<DefaultsInput>({
    resolver: zodResolver(defaultsSchema),
    defaultValues: {
      paymentTermsDays: cfg.paymentTermsDays ?? 30,
      proformaValidityDays: cfg.proformaValidityDays ?? 15,
      quotationValidityDays: cfg.quotationValidityDays ?? 30,
      sacCode: cfg.sacCode ?? '',
      gstRates: {
        services: (cfg.gstRates?.services ?? 18) as DefaultsInput['gstRates']['services'],
        goods: (cfg.gstRates?.goods ?? 18) as DefaultsInput['gstRates']['goods'],
        exportZeroRated: 0,
      },
    },
  });

  function onSubmit(data: DefaultsInput) {
    startTransition(async () => {
      const result = await updateCompanySettings('defaults', data);

      if (!result.ok) {
        if ('fieldErrors' in result) {
          for (const [field, msgs] of Object.entries(result.fieldErrors)) {
            toast.error(`${field}: ${msgs.join(', ')}`);
          }
        } else if ('error' in result) {
          toast.error(result.error);
        }
        return;
      }

      toast.success('Defaults saved.');
      reset(data);
    });
  }

  function handleReset() {
    startReset(async () => {
      const result = await resetCompanySettings('defaults');
      if (!result.ok && 'error' in result) {
        toast.error(result.error);
        return;
      }
      toast.success('Defaults reset to file defaults.');
    });
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate aria-label="Defaults settings form">
      <SectionForm
        title="Defaults"
        description="Payment terms, document validity, SAC code, and GST rates applied when no item-level override exists."
        lastEditedAt={null}
        lastEditedBy={null}
        isLocked={isLocked}
        onReset={handleReset}
        isResetting={isResetting}
        actions={
          <Button
            type="submit"
            disabled={!isDirty || isPending || isLocked}
            aria-disabled={!isDirty || isPending || isLocked}
            className="min-h-[44px] w-full sm:w-auto"
          >
            {isPending ? 'Saving…' : 'Save defaults'}
          </Button>
        }
      >
        {/* Payment terms */}
        <div>
          <Label htmlFor="paymentTermsDays" className="text-xs font-medium uppercase tracking-wide">
            Payment terms (days) <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="paymentTermsDays"
            type="number"
            inputMode="numeric"
            min={0}
            max={365}
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.paymentTermsDays}
            aria-describedby="paymentTermsDays-hint paymentTermsDays-error"
            className="mt-1 min-h-[44px]"
            {...register('paymentTermsDays', { valueAsNumber: true })}
          />
          <p id="paymentTermsDays-hint" className="mt-0.5 text-[10px] text-muted-foreground">
            0–365 days. Applied to new invoices when customer has no override.
          </p>
          {errors.paymentTermsDays && (
            <p id="paymentTermsDays-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.paymentTermsDays.message}
            </p>
          )}
        </div>

        {/* Proforma validity */}
        <div>
          <Label
            htmlFor="proformaValidityDays"
            className="text-xs font-medium uppercase tracking-wide"
          >
            Proforma validity (days) <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="proformaValidityDays"
            type="number"
            inputMode="numeric"
            min={1}
            max={90}
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.proformaValidityDays}
            aria-describedby={errors.proformaValidityDays ? 'proformaValidity-error' : undefined}
            className="mt-1 min-h-[44px]"
            {...register('proformaValidityDays', { valueAsNumber: true })}
          />
          {errors.proformaValidityDays && (
            <p id="proformaValidity-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.proformaValidityDays.message}
            </p>
          )}
        </div>

        {/* Quotation validity */}
        <div>
          <Label
            htmlFor="quotationValidityDays"
            className="text-xs font-medium uppercase tracking-wide"
          >
            Quotation validity (days) <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="quotationValidityDays"
            type="number"
            inputMode="numeric"
            min={1}
            max={90}
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.quotationValidityDays}
            aria-describedby={errors.quotationValidityDays ? 'quotationValidity-error' : undefined}
            className="mt-1 min-h-[44px]"
            {...register('quotationValidityDays', { valueAsNumber: true })}
          />
          {errors.quotationValidityDays && (
            <p id="quotationValidity-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.quotationValidityDays.message}
            </p>
          )}
        </div>

        {/* SAC code */}
        <div>
          <Label htmlFor="sacCode" className="text-xs font-medium uppercase tracking-wide">
            Default SAC code <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="sacCode"
            type="text"
            inputMode="numeric"
            maxLength={6}
            placeholder="998314"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.sacCode}
            aria-describedby="sacCode-hint sacCode-error"
            className="mt-1 min-h-[44px] font-mono"
            {...register('sacCode')}
          />
          <p id="sacCode-hint" className="mt-0.5 text-[10px] text-muted-foreground">
            6-digit SAC code used when no item-level override is set.
          </p>
          {errors.sacCode && (
            <p id="sacCode-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.sacCode.message}
            </p>
          )}
        </div>

        {/* GST rate — services */}
        <div>
          <Label htmlFor="gstRateServices" className="text-xs font-medium uppercase tracking-wide">
            GST rate — services <span aria-hidden="true">*</span>
          </Label>
          <Controller
            name="gstRates.services"
            control={control}
            render={({ field }) => (
              <Select
                value={String(field.value)}
                onValueChange={(v: string) => field.onChange(Number(v))}
                disabled={isLocked}
              >
                <SelectTrigger
                  id="gstRateServices"
                  aria-label="Default GST rate for services"
                  className="mt-1 min-h-[44px]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GST_RATES.map((r) => (
                    <SelectItem key={r} value={String(r)}>
                      {r}%
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          {errors.gstRates?.services && (
            <p role="alert" className="mt-1 text-xs text-destructive">
              {errors.gstRates.services.message}
            </p>
          )}
        </div>

        {/* GST rate — goods */}
        <div>
          <Label htmlFor="gstRateGoods" className="text-xs font-medium uppercase tracking-wide">
            GST rate — goods <span aria-hidden="true">*</span>
          </Label>
          <Controller
            name="gstRates.goods"
            control={control}
            render={({ field }) => (
              <Select
                value={String(field.value)}
                onValueChange={(v: string) => field.onChange(Number(v))}
                disabled={isLocked}
              >
                <SelectTrigger
                  id="gstRateGoods"
                  aria-label="Default GST rate for goods"
                  className="mt-1 min-h-[44px]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GST_RATES.map((r) => (
                    <SelectItem key={r} value={String(r)}>
                      {r}%
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          {errors.gstRates?.goods && (
            <p role="alert" className="mt-1 text-xs text-destructive">
              {errors.gstRates.goods.message}
            </p>
          )}
        </div>

        {/* Export zero-rated — display only */}
        <div className="col-span-1 rounded-xl border border-border/60 bg-muted/30 p-3 sm:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Export zero-rated GST
          </p>
          <p className="mt-0.5 font-mono text-sm text-foreground">0%</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            Fixed at 0% per IGST Act. Cannot be changed.
          </p>
        </div>
      </SectionForm>
    </form>
  );
}
