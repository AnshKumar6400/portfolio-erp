'use client';

import { ContactForm } from '@/components/masters/ContactForm';
import { Button } from '@/components/ui/button';
import type { ContactInput } from '@/server/schemas/contact';
import * as React from 'react';

interface ContactRowProps {
  contactId: string;
  organizationId: string;
  /** Rendered content of the main data row — passed as children so the server component controls markup. */
  rowContent: React.ReactNode;
  /** Whether the deactivate button should be rendered. */
  isActive: boolean;
  defaultValues: Partial<ContactInput>;
  onSave: (values: ContactInput) => Promise<{ ok: boolean; error?: string }>;
  /** Form action for the Deactivate <form>. */
  deactivateAction: (fd: FormData) => Promise<void>;
  /** Form action for the Activate <form> (shown when the contact is inactive). */
  activateAction: (fd: FormData) => Promise<void>;
}

/**
 * Client wrapper around a single contact table row.
 * Renders the data row + an expandable edit row beneath it.
 */
export function ContactRow({
  contactId,
  organizationId,
  rowContent,
  isActive,
  defaultValues,
  onSave,
  deactivateAction,
  activateAction,
}: ContactRowProps) {
  const [editOpen, setEditOpen] = React.useState(false);

  return (
    <React.Fragment>
      {/* Data row */}
      <tr className="hover:bg-muted/30 transition-colors">
        {rowContent}
        <td className="px-4 py-3 text-right">
          <div className="flex items-center justify-end gap-1">
            {isActive && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-xs"
                onClick={() => setEditOpen((v) => !v)}
              >
                {editOpen ? 'Cancel' : 'Edit'}
              </Button>
            )}
            {isActive && (
              <form action={deactivateAction}>
                <Button
                  type="submit"
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:bg-destructive/10 text-xs"
                >
                  Deactivate
                </Button>
              </form>
            )}
            {!isActive && (
              <form action={activateAction}>
                <Button type="submit" variant="ghost" size="sm" className="text-xs">
                  Activate
                </Button>
              </form>
            )}
          </div>
        </td>
      </tr>

      {/* Expandable edit row */}
      {editOpen && (
        <tr>
          <td colSpan={5} className="bg-muted/20 px-4 py-4 border-b">
            <div className="max-w-2xl">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Edit contact
              </p>
              <ContactForm
                organizationId={organizationId}
                contactId={contactId}
                defaultValues={defaultValues}
                onSave={async (values) => {
                  const result = await onSave(values);
                  if (result.ok) setEditOpen(false);
                  return result;
                }}
              />
            </div>
          </td>
        </tr>
      )}
    </React.Fragment>
  );
}
