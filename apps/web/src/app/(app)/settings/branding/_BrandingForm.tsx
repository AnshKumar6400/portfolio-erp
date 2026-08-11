'use client';

import { SectionForm } from '@/components/settings/SectionForm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CompanyConfig } from '@/lib/company-config';
import { resetCompanySettings, updateCompanySettings } from '@/server/actions/company-settings';
import { type BrandingInput, brandingSchema } from '@/server/schemas/settings';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

interface BrandingFormProps {
  cfg: CompanyConfig['branding'];
  isLocked: boolean;
}

function ColorSwatch({ color }: { color: string }) {
  const valid = /^#[0-9A-Fa-f]{6}$/.test(color);
  return (
    <span
      aria-hidden="true"
      className="inline-block size-4 shrink-0 rounded-sm border border-border"
      style={{ backgroundColor: valid ? color : 'transparent' }}
    />
  );
}

export function BrandingForm({ cfg, isLocked }: BrandingFormProps) {
  const [isPending, startTransition] = useTransition();
  const [isResetting, startReset] = useTransition();

  const cfgExtra = cfg as Record<string, unknown>;

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isDirty },
  } = useForm<BrandingInput>({
    resolver: zodResolver(brandingSchema),
    defaultValues: {
      primaryColor: cfg.primaryColor ?? '#10B981',
      secondaryColor: cfg.secondaryColor ?? '#000000',
      accentColor: (cfgExtra.accentColor as string | undefined) ?? '',
      displayFont: (cfgExtra.displayFont as string | undefined) ?? cfg.fontFamily ?? '',
      bodyFont: (cfgExtra.bodyFont as string | undefined) ?? 'Inter',
      logoFile: cfg.logoFile ?? '',
      wordmarkText: cfg.wordmarkText ?? '',
      subtitleText: cfg.subtitleText ?? '',
    },
  });

  const primaryColor = watch('primaryColor');
  const secondaryColor = watch('secondaryColor');
  const accentColor = watch('accentColor');

  function onSubmit(data: BrandingInput) {
    startTransition(async () => {
      const result = await updateCompanySettings('branding', data);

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

      toast.success('Branding settings saved.');
      reset(data);
    });
  }

  function handleReset() {
    startReset(async () => {
      const result = await resetCompanySettings('branding');
      if (!result.ok && 'error' in result) {
        toast.error(result.error);
        return;
      }
      toast.success('Branding reset to file defaults.');
    });
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate aria-label="Branding settings form">
      <SectionForm
        title="Branding"
        description="Logo, wordmark, colour palette, and fonts used across UI and PDFs."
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
            {isPending ? 'Saving…' : 'Save branding'}
          </Button>
        }
      >
        {/* Primary colour */}
        <div>
          <Label
            htmlFor="primaryColor"
            className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide"
          >
            Primary colour <span aria-hidden="true">*</span>
            <ColorSwatch color={primaryColor} />
          </Label>
          <Input
            id="primaryColor"
            type="text"
            placeholder="#10B981"
            maxLength={7}
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.primaryColor}
            aria-describedby={errors.primaryColor ? 'primaryColor-error' : undefined}
            className="mt-1 min-h-[44px] font-mono uppercase"
            {...register('primaryColor')}
          />
          {errors.primaryColor && (
            <p id="primaryColor-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.primaryColor.message}
            </p>
          )}
        </div>

        {/* Secondary colour */}
        <div>
          <Label
            htmlFor="secondaryColor"
            className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide"
          >
            Secondary colour <span aria-hidden="true">*</span>
            <ColorSwatch color={secondaryColor} />
          </Label>
          <Input
            id="secondaryColor"
            type="text"
            placeholder="#000000"
            maxLength={7}
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.secondaryColor}
            aria-describedby={errors.secondaryColor ? 'secondaryColor-error' : undefined}
            className="mt-1 min-h-[44px] font-mono uppercase"
            {...register('secondaryColor')}
          />
          {errors.secondaryColor && (
            <p id="secondaryColor-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.secondaryColor.message}
            </p>
          )}
        </div>

        {/* Accent colour */}
        <div>
          <Label
            htmlFor="accentColor"
            className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide"
          >
            Accent colour
            {accentColor && <ColorSwatch color={accentColor} />}
          </Label>
          <Input
            id="accentColor"
            type="text"
            placeholder="#059669 (optional)"
            maxLength={7}
            disabled={isLocked}
            aria-invalid={!!errors.accentColor}
            aria-describedby={errors.accentColor ? 'accentColor-error' : undefined}
            className="mt-1 min-h-[44px] font-mono uppercase"
            {...register('accentColor')}
          />
          {errors.accentColor && (
            <p id="accentColor-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.accentColor.message}
            </p>
          )}
        </div>

        {/* Wordmark */}
        <div>
          <Label htmlFor="wordmarkText" className="text-xs font-medium uppercase tracking-wide">
            Wordmark text <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="wordmarkText"
            type="text"
            placeholder="RAPID CIRCUITRY"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.wordmarkText}
            aria-describedby={errors.wordmarkText ? 'wordmarkText-error' : undefined}
            className="mt-1 min-h-[44px]"
            {...register('wordmarkText')}
          />
          {errors.wordmarkText && (
            <p id="wordmarkText-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.wordmarkText.message}
            </p>
          )}
        </div>

        {/* Subtitle */}
        <div>
          <Label htmlFor="subtitleText" className="text-xs font-medium uppercase tracking-wide">
            Subtitle text
          </Label>
          <Input
            id="subtitleText"
            type="text"
            placeholder="Caropet Technologies Private Limited"
            disabled={isLocked}
            className="mt-1 min-h-[44px]"
            {...register('subtitleText')}
          />
        </div>

        {/* Display font */}
        <div>
          <Label htmlFor="displayFont" className="text-xs font-medium uppercase tracking-wide">
            Display font <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="displayFont"
            type="text"
            placeholder="Mokoto"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.displayFont}
            aria-describedby={errors.displayFont ? 'displayFont-error' : undefined}
            className="mt-1 min-h-[44px]"
            {...register('displayFont')}
          />
          {errors.displayFont && (
            <p id="displayFont-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.displayFont.message}
            </p>
          )}
        </div>

        {/* Body font */}
        <div>
          <Label htmlFor="bodyFont" className="text-xs font-medium uppercase tracking-wide">
            Body font <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="bodyFont"
            type="text"
            placeholder="Inter"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.bodyFont}
            aria-describedby={errors.bodyFont ? 'bodyFont-error' : undefined}
            className="mt-1 min-h-[44px]"
            {...register('bodyFont')}
          />
          {errors.bodyFont && (
            <p id="bodyFont-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.bodyFont.message}
            </p>
          )}
        </div>

        {/* Logo file — full width */}
        <div className="col-span-1 sm:col-span-2">
          <Label htmlFor="logoFile" className="text-xs font-medium uppercase tracking-wide">
            Logo file path or URL <span aria-hidden="true">*</span>
          </Label>
          <Input
            id="logoFile"
            type="text"
            placeholder="https://blob.vercel-storage.com/logo.png"
            disabled={isLocked}
            aria-required="true"
            aria-invalid={!!errors.logoFile}
            aria-describedby="logoFile-hint logoFile-error"
            className="mt-1 min-h-[44px]"
            {...register('logoFile')}
          />
          <p id="logoFile-hint" className="mt-0.5 text-[10px] text-muted-foreground">
            Upload the logo to Vercel Blob first, then paste the public URL here.
          </p>
          {errors.logoFile && (
            <p id="logoFile-error" role="alert" className="mt-1 text-xs text-destructive">
              {errors.logoFile.message}
            </p>
          )}
        </div>
      </SectionForm>
    </form>
  );
}
