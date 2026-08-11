'use client';

import { SectionForm } from '@/components/settings/SectionForm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CompanyConfig } from '@/lib/company-config';
import { resetCompanySettings, updateCompanySettings } from '@/server/actions/company-settings';
import { type ContactInput, contactSchema } from '@/server/schemas/settings';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

interface ContactFormProps {
  cfg: CompanyConfig['contact'];
  isLocked: boolean;
}

export function ContactForm({ cfg, isLocked }: ContactFormProps) {
  const [isPending, startTransition] = useTransition();
  const [isResetting, startReset] = useTransition();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ContactInput>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      phone: cfg.phone ?? '',
      primaryEmail: cfg.primaryEmail ?? '',
      ceoEmail: cfg.ceoEmail ?? '',
      website: cfg.website ?? '',
    },
  });

  function onSubmit(data: ContactInput) {
    startTransition(async () => {
      const result = await updateCompanySettings('contact', data);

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

      toast.success('Contact settings saved.');
      reset(data);
    });
  }

  function handleReset() {
    startReset(async () => {
      const result = await resetCompanySettings('contact');
      if (!result.ok && 'error' in result) {
        toast.error(result.error);
        return;
      }
      toast.success('Contact reset to file defaults.');
    });
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate aria-label="Contact settings form">
      <SectionForm
        title="Contact"
        description="Phone, email addresses, and website printed on all documents."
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
            {isPending ? 'Saving…' : 'Save contact'}
          </Button>
        }
      >
        {/* Phone */}
        <div>
          <Label htmlFor="phone" className="text-xs font-medium uppercase tracking-wide">
            Phone <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="phone"
            type="tel"
            inputMode="tel"
            placeholder="+91-6301406645"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.phone}
            aria-describedby="phone-hint phone-error"
            className="mt-1 min-h-[44px]"
            {...register('phone')}
          />
          <p id="phone-hint" className="mt-0.5 text-[10px] text-muted-foreground">
            E.164 format starting with +91, e.g. +91-9876543210
          </p>
          {errors.phone && (
            <p id="phone-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.phone.message}
            </p>
          )}
        </div>

        {/* Primary email */}
        <div>
          <Label htmlFor="primaryEmail" className="text-xs font-medium uppercase tracking-wide">
            Primary email <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="primaryEmail"
            type="email"
            inputMode="email"
            placeholder="accounts@rapidcircuitry.com"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.primaryEmail}
            aria-describedby={errors.primaryEmail ? 'primaryEmail-error' : undefined}
            className="mt-1 min-h-[44px]"
            {...register('primaryEmail')}
          />
          {errors.primaryEmail && (
            <p id="primaryEmail-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.primaryEmail.message}
            </p>
          )}
        </div>

        {/* CEO email */}
        <div>
          <Label htmlFor="ceoEmail" className="text-xs font-medium uppercase tracking-wide">
            CEO email <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="ceoEmail"
            type="email"
            inputMode="email"
            placeholder="aditya@rapidcircuitry.com"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.ceoEmail}
            aria-describedby={errors.ceoEmail ? 'ceoEmail-error' : undefined}
            className="mt-1 min-h-[44px]"
            {...register('ceoEmail')}
          />
          {errors.ceoEmail && (
            <p id="ceoEmail-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.ceoEmail.message}
            </p>
          )}
        </div>

        {/* Website */}
        <div>
          <Label htmlFor="website" className="text-xs font-medium uppercase tracking-wide">
            Website <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="website"
            type="url"
            inputMode="url"
            placeholder="https://www.rapidcircuitry.com"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.website}
            aria-describedby={errors.website ? 'website-error' : undefined}
            className="mt-1 min-h-[44px]"
            {...register('website')}
          />
          {errors.website && (
            <p id="website-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.website.message}
            </p>
          )}
        </div>
      </SectionForm>
    </form>
  );
}
