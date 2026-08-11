'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  collectFormErrorMessages,
  focusFirstInvalidField,
  summarizeErrors,
} from '@/lib/form-errors';
import { type ContactInput, contactInputSchema } from '@/server/schemas/contact';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface ContactFormProps {
  organizationId: string;
  defaultValues?: Partial<ContactInput>;
  contactId?: string;
  onSave: (values: ContactInput) => Promise<{ ok: boolean; error?: string }>;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function ContactForm({ defaultValues, onSave }: ContactFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ContactInput>({
    resolver: zodResolver(contactInputSchema),
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      designation: '',
      isPrimary: false,
      ...defaultValues,
    },
  });

  function onSubmit(values: ContactInput) {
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
      toast.success('Contact saved.');
      reset();
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit, (formErrors) => {
        toast.error(summarizeErrors(collectFormErrorMessages(formErrors)));
        focusFirstInvalidField();
      })}
      noValidate
      className="space-y-4"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Name */}
        <div className="space-y-1">
          <Label htmlFor="contact-name">
            Name{' '}
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          </Label>
          <Input
            id="contact-name"
            placeholder="Full name"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'contact-name-err' : undefined}
            {...register('name')}
          />
          {errors.name && (
            <p id="contact-name-err" className="text-xs text-destructive" role="alert">
              {errors.name.message}
            </p>
          )}
        </div>

        {/* Designation */}
        <div className="space-y-1">
          <Label htmlFor="contact-designation">Designation</Label>
          <Input
            id="contact-designation"
            placeholder="Accounts Manager"
            {...register('designation')}
          />
        </div>

        {/* Email */}
        <div className="space-y-1">
          <Label htmlFor="contact-email">Email</Label>
          <Input
            id="contact-email"
            type="email"
            placeholder="contact@company.com"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'contact-email-err' : undefined}
            {...register('email')}
          />
          {errors.email && (
            <p id="contact-email-err" className="text-xs text-destructive" role="alert">
              {errors.email.message}
            </p>
          )}
        </div>

        {/* Phone */}
        <div className="space-y-1">
          <Label htmlFor="contact-phone">Phone</Label>
          <Input
            id="contact-phone"
            type="tel"
            inputMode="tel"
            placeholder="+91-9876543210"
            {...register('phone')}
          />
        </div>
      </div>

      {/* isPrimary */}
      <div className="space-y-1">
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 rounded border-input"
            {...register('isPrimary')}
          />
          Primary contact (receives order notifications)
        </label>
      </div>

      {/* Server error banner */}
      {serverError && (
        <p
          className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          role="alert"
          aria-live="assertive"
        >
          {serverError}
        </p>
      )}

      {/* Actions */}
      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Saving…' : 'Save contact'}
        </Button>
      </div>
    </form>
  );
}
