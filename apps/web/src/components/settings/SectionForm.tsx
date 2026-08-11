'use client';

import { AuditFooter } from '@/components/settings/AuditFooter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * SectionForm — reusable wrapper for every Settings section form.
 *
 * Provides:
 * - Consistent card layout with title + description.
 * - Sticky mobile save bar (Save + Reset to defaults).
 * - AuditFooter showing last edit actor + timestamp.
 * - SETTINGS_LOCKED banner when env var is set (passed as prop from server).
 *
 * The actual <form> element and submit handler live in the child component
 * so each section can use its own react-hook-form instance.
 */

interface SectionFormProps {
  /** Section heading shown in the card header. */
  title: string;
  /** Subtitle shown below the title. */
  description: string;
  /** ISO timestamp of the last edit, or null. */
  lastEditedAt: string | null;
  /** Display name/email of the last editor, or null. */
  lastEditedBy: string | null;
  /** Whether the section currently has a DB override (shows badge). */
  isOverridden?: boolean;
  /** Whether settings writes are globally locked (SETTINGS_LOCKED env). */
  isLocked?: boolean;
  /** Called when the user confirms "Reset to file defaults". */
  onReset?: () => void | Promise<void>;
  /** Whether a reset is in progress (disables button). */
  isResetting?: boolean;
  /** Form content — inputs, selects, switches, etc. */
  children: ReactNode;
  /** Save / Cancel bar content provided by the child form. */
  actions?: ReactNode;
}

export function SectionForm({
  title,
  description,
  lastEditedAt,
  lastEditedBy,
  isOverridden = false,
  isLocked = false,
  onReset,
  isResetting = false,
  children,
  actions,
}: SectionFormProps) {
  return (
    <>
      {isLocked && (
        <div
          role="alert"
          aria-live="polite"
          className="mb-6 flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>Settings are temporarily locked by super-admin.</span>
        </div>
      )}

      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-start justify-between gap-4 border-b border-border/60 bg-muted/30">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              {title}
              {isOverridden && (
                <Badge
                  variant="success"
                  aria-label="This section has been customised from file defaults"
                >
                  Customised
                </Badge>
              )}
            </CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>

          {onReset && isOverridden && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isResetting || isLocked}
              onClick={onReset}
              className="hidden shrink-0 sm:flex"
              aria-label={`Reset ${title} to file defaults`}
            >
              {isResetting ? 'Resetting…' : 'Reset to defaults'}
            </Button>
          )}
        </CardHeader>

        <CardContent className="space-y-6 p-6">
          <div className="grid gap-4 sm:grid-cols-2">{children}</div>

          <div className="border-t border-border/60 pt-4">
            <AuditFooter
              lastEditedAt={lastEditedAt}
              lastEditedBy={lastEditedBy}
              sectionLabel={title}
            />
          </div>
        </CardContent>

        {/* Desktop action footer */}
        {actions && (
          <div className="hidden items-center justify-end gap-3 border-t border-border/60 bg-muted/30 px-6 py-4 sm:flex">
            {actions}
          </div>
        )}
      </Card>

      {/* Sticky mobile save bar */}
      <div
        aria-label="Save actions"
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-border bg-background/95 px-4 py-3 shadow-pop backdrop-blur sm:hidden"
      >
        <div className="flex-1">{actions}</div>

        {onReset && isOverridden && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isResetting || isLocked}
            onClick={onReset}
            aria-label={`Reset ${title} to file defaults`}
          >
            {isResetting ? '…' : 'Reset'}
          </Button>
        )}
      </div>
    </>
  );
}
