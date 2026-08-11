'use client';

import { SectionForm } from '@/components/settings/SectionForm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CompanyConfig } from '@/lib/company-config';
import { resetCompanySettings, updateCompanySettings } from '@/server/actions/company-settings';
import { type BankingInput, bankingSchema } from '@/server/schemas/settings';
import { zodResolver } from '@hookform/resolvers/zod';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rapidcircuitry/ui';
import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

interface BankingFormProps {
  cfg: CompanyConfig['banking']['primary'];
  isLocked: boolean;
}

const ACCOUNT_TYPES = ['Current', 'Savings', 'EEFC', 'CC', 'OD'] as const;

export function BankingForm({ cfg, isLocked }: BankingFormProps) {
  const [isPending, startTransition] = useTransition();
  const [isResetting, startReset] = useTransition();

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isDirty },
  } = useForm<BankingInput>({
    resolver: zodResolver(bankingSchema),
    defaultValues: {
      accountName: cfg.accountName ?? '',
      bankName: cfg.bankName ?? '',
      accountNumber: cfg.accountNumber ?? '',
      ifsc: cfg.ifsc ?? '',
      accountType: (cfg.accountType as BankingInput['accountType']) ?? 'Current',
      branch: cfg.branch ?? '',
      swift: cfg.swift ?? '',
    },
  });

  const accountType = watch('accountType');

  function onSubmit(data: BankingInput) {
    startTransition(async () => {
      const result = await updateCompanySettings('banking', data);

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

      toast.success('Banking settings saved.');
      reset(data);
    });
  }

  function handleReset() {
    startReset(async () => {
      const result = await resetCompanySettings('banking');
      if (!result.ok && 'error' in result) {
        toast.error(result.error);
        return;
      }
      toast.success('Banking reset to file defaults.');
    });
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate aria-label="Banking settings form">
      <SectionForm
        title="Banking"
        description="Primary settlement account details shown on invoices."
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
            {isPending ? 'Saving…' : 'Save banking'}
          </Button>
        }
      >
        {/* Account name — full width */}
        <div className="col-span-1 sm:col-span-2">
          <Label htmlFor="accountName" className="text-xs font-medium uppercase tracking-wide">
            Account name <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="accountName"
            type="text"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.accountName}
            aria-describedby={errors.accountName ? 'accountName-error' : undefined}
            className="mt-1 min-h-[44px]"
            {...register('accountName')}
          />
          {errors.accountName && (
            <p id="accountName-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.accountName.message}
            </p>
          )}
        </div>

        {/* Bank name */}
        <div>
          <Label htmlFor="bankName" className="text-xs font-medium uppercase tracking-wide">
            Bank name <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="bankName"
            type="text"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.bankName}
            aria-describedby={errors.bankName ? 'bankName-error' : undefined}
            className="mt-1 min-h-[44px]"
            {...register('bankName')}
          />
          {errors.bankName && (
            <p id="bankName-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.bankName.message}
            </p>
          )}
        </div>

        {/* Account type */}
        <div>
          <Label htmlFor="accountType" className="text-xs font-medium uppercase tracking-wide">
            Account type <span aria-hidden="true">*</span>
          </Label>
          <Select
            value={accountType}
            onValueChange={(v: string) =>
              setValue('accountType', v as BankingInput['accountType'], { shouldDirty: true })
            }
            disabled={isLocked}
          >
            <SelectTrigger id="accountType" aria-label="Account type" className="mt-1 min-h-[44px]">
              <SelectValue placeholder="Select type" />
            </SelectTrigger>
            <SelectContent>
              {ACCOUNT_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.accountType && (
            <p role="alert" className="mt-1 text-xs text-destructive">
              {errors.accountType.message}
            </p>
          )}
        </div>

        {/* Account number */}
        <div>
          <Label htmlFor="accountNumber" className="text-xs font-medium uppercase tracking-wide">
            Account number <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="accountNumber"
            type="text"
            inputMode="numeric"
            maxLength={20}
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.accountNumber}
            aria-describedby="accountNumber-hint accountNumber-error"
            className="mt-1 min-h-[44px] font-mono"
            {...register('accountNumber')}
          />
          <p id="accountNumber-hint" className="mt-0.5 text-[10px] text-muted-foreground">
            Alphanumeric, max 20 characters. Displayed masked in audit log.
          </p>
          {errors.accountNumber && (
            <p id="accountNumber-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.accountNumber.message}
            </p>
          )}
        </div>

        {/* IFSC */}
        <div>
          <Label htmlFor="ifsc" className="text-xs font-medium uppercase tracking-wide">
            IFSC <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="ifsc"
            type="text"
            inputMode="text"
            maxLength={11}
            placeholder="KKBK0007461"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.ifsc}
            aria-describedby={errors.ifsc ? 'ifsc-error' : undefined}
            className="mt-1 min-h-[44px] font-mono uppercase"
            {...register('ifsc')}
          />
          {errors.ifsc && (
            <p id="ifsc-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.ifsc.message}
            </p>
          )}
        </div>

        {/* Branch */}
        <div>
          <Label htmlFor="branch" className="text-xs font-medium uppercase tracking-wide">
            Branch
          </Label>
          <Input
            id="branch"
            type="text"
            disabled={isLocked}
            className="mt-1 min-h-[44px]"
            {...register('branch')}
          />
        </div>

        {/* SWIFT */}
        <div>
          <Label htmlFor="swift" className="text-xs font-medium uppercase tracking-wide">
            SWIFT / BIC
          </Label>
          <Input
            id="swift"
            type="text"
            placeholder="KKBKINBB (optional)"
            disabled={isLocked}
            aria-invalid={!!errors.swift}
            aria-describedby={errors.swift ? 'swift-error' : undefined}
            className="mt-1 min-h-[44px] font-mono uppercase"
            {...register('swift')}
          />
          {errors.swift && (
            <p id="swift-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.swift.message}
            </p>
          )}
        </div>
      </SectionForm>
    </form>
  );
}
