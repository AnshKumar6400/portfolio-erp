'use client';

import { SectionForm } from '@/components/settings/SectionForm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CompanyConfig } from '@/lib/company-config';
import { updateCompanySettings } from '@/server/actions/company-settings';
import { type GstWriteableInput, gstWriteableSchema } from '@/server/schemas/settings';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Switch,
} from '@rapidcircuitry/ui';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

interface GstFormProps {
  cfg: CompanyConfig['gst'];
  isLocked: boolean;
}

function ReadOnlyGstField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-mono text-sm text-foreground">{value || '—'}</p>
      <p className="mt-0.5 text-[10px] text-muted-foreground">
        Contact your developer to change this field.
      </p>
    </div>
  );
}

export function GstForm({ cfg, isLocked }: GstFormProps) {
  const [isPending, startTransition] = useTransition();
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmedEInvoice, setConfirmedEInvoice] = useState(false);
  const [enableConfirmText, setEnableConfirmText] = useState('');

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isDirty },
  } = useForm<GstWriteableInput>({
    resolver: zodResolver(gstWriteableSchema),
    defaultValues: {
      lutArn: cfg.lutArn ?? '',
      lutValidFrom: cfg.lutValidFrom ?? undefined,
      lutValidTo: cfg.lutValidTo ?? undefined,
      eInvoiceApplicable: cfg.eInvoiceApplicable ?? false,
    },
  });

  const eInvoiceValue = watch('eInvoiceApplicable');

  function handleEInvoiceToggle(checked: boolean) {
    if (checked && cfg.eInvoiceApplicable !== true) {
      setShowConfirmModal(true);
      return;
    }
    setValue('eInvoiceApplicable', checked, { shouldDirty: true });
  }

  function handleConfirmEInvoice() {
    setConfirmedEInvoice(true);
    setValue('eInvoiceApplicable', true, { shouldDirty: true });
    setShowConfirmModal(false);
  }

  function handleCancelEInvoice() {
    setShowConfirmModal(false);
    setEnableConfirmText('');
  }

  function onSubmit(data: GstWriteableInput) {
    startTransition(async () => {
      const result = await updateCompanySettings('gst', data, {
        confirmed: confirmedEInvoice,
      });

      if ('requiresConfirmation' in result && result.requiresConfirmation) {
        setShowConfirmModal(true);
        return;
      }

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

      toast.success('GST settings saved.');
      setConfirmedEInvoice(false);
    });
  }

  return (
    <>
      <form onSubmit={handleSubmit(onSubmit)} noValidate aria-label="GST settings form">
        <SectionForm
          title="GST"
          description="LUT details and e-invoice applicability. Registration fields are read-only."
          lastEditedAt={null}
          lastEditedBy={null}
          isLocked={isLocked}
          actions={
            <Button
              type="submit"
              disabled={!isDirty || isPending || isLocked}
              aria-disabled={!isDirty || isPending || isLocked}
              className="min-h-[44px] w-full sm:w-auto"
            >
              {isPending ? 'Saving…' : 'Save GST settings'}
            </Button>
          }
        >
          {/* Read-only fields */}
          <ReadOnlyGstField label="GSTIN" value={cfg.gstin} />
          <ReadOnlyGstField label="Registration type" value={cfg.registrationType} />
          <ReadOnlyGstField label="Registration state" value={cfg.registrationState} />
          <ReadOnlyGstField label="State code" value={cfg.stateCode} />
          <ReadOnlyGstField label="IRP provider" value={cfg.irpProvider} />
          <ReadOnlyGstField label="LUT required" value={cfg.lutRequired ? 'Yes' : 'No'} />

          {/* Writable: LUT ARN */}
          <div className="col-span-1 sm:col-span-2">
            <Label htmlFor="lutArn" className="text-xs font-medium uppercase tracking-wide">
              LUT ARN
            </Label>
            <Input
              id="lutArn"
              type="text"
              placeholder="e.g. AD360622037640D"
              disabled={isLocked}
              aria-invalid={!!errors.lutArn}
              aria-describedby={errors.lutArn ? 'lutArn-error' : undefined}
              className="mt-1 min-h-[44px] font-mono"
              {...register('lutArn')}
            />
            {errors.lutArn && (
              <p id="lutArn-error" role="alert" className="mt-1 text-xs text-destructive">
                {errors.lutArn.message}
              </p>
            )}
          </div>

          {/* Writable: LUT Valid From */}
          <div>
            <Label htmlFor="lutValidFrom" className="text-xs font-medium uppercase tracking-wide">
              LUT Valid From
            </Label>
            <Input
              id="lutValidFrom"
              type="date"
              disabled={isLocked}
              aria-invalid={!!errors.lutValidFrom}
              aria-describedby={errors.lutValidFrom ? 'lutValidFrom-error' : undefined}
              className="mt-1 min-h-[44px]"
              {...register('lutValidFrom')}
            />
            {errors.lutValidFrom && (
              <p id="lutValidFrom-error" role="alert" className="mt-1 text-xs text-destructive">
                {errors.lutValidFrom.message}
              </p>
            )}
          </div>

          {/* Writable: LUT Valid To */}
          <div>
            <Label htmlFor="lutValidTo" className="text-xs font-medium uppercase tracking-wide">
              LUT Valid To
            </Label>
            <Input
              id="lutValidTo"
              type="date"
              disabled={isLocked}
              aria-invalid={!!errors.lutValidTo}
              aria-describedby={errors.lutValidTo ? 'lutValidTo-error' : undefined}
              className="mt-1 min-h-[44px]"
              {...register('lutValidTo')}
            />
            {errors.lutValidTo && (
              <p id="lutValidTo-error" role="alert" className="mt-1 text-xs text-destructive">
                {errors.lutValidTo.message}
              </p>
            )}
          </div>

          {/* Writable: e-invoice switch */}
          <div className="col-span-1 sm:col-span-2 flex items-start justify-between gap-4 rounded-xl border border-border/60 bg-muted/30 p-4">
            <div>
              <Label htmlFor="eInvoiceApplicable" className="text-sm font-medium">
                E-invoice applicable
              </Label>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Once enabled, every B2B tax invoice must carry an IRN. This is irreversible.
              </p>
              {cfg.eInvoiceApplicable === true && (
                <p className="mt-1 text-xs font-medium text-primary">
                  Active — cannot be disabled.
                </p>
              )}
            </div>
            <Switch
              id="eInvoiceApplicable"
              checked={eInvoiceValue ?? false}
              disabled={isLocked || cfg.eInvoiceApplicable === true}
              onCheckedChange={handleEInvoiceToggle}
              aria-label="Toggle e-invoice applicability"
            />
          </div>
        </SectionForm>
      </form>

      <Dialog
        open={showConfirmModal}
        onOpenChange={(open) => {
          if (!open) handleCancelEInvoice();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enable e-invoicing?</DialogTitle>
            <DialogDescription>
              Once enabled, every B2B tax invoice must carry an IRN from NIC IRP. This is{' '}
              <strong>irreversible</strong> — e-invoicing cannot be disabled once active under GST
              regulation. Type <strong>ENABLE</strong> below to confirm.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Input
              type="text"
              value={enableConfirmText}
              onChange={(e) => setEnableConfirmText(e.target.value)}
              placeholder="Type ENABLE to confirm"
              className="font-mono"
              aria-label="Type ENABLE to confirm e-invoice activation"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={handleCancelEInvoice}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmEInvoice}
              disabled={enableConfirmText !== 'ENABLE'}
              aria-disabled={enableConfirmText !== 'ENABLE'}
            >
              Yes, irreversibly enable
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
