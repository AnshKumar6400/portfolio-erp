import { cn } from '@/lib/utils';
import type * as React from 'react';

/**
 * Standard page header used across every ERP page. Renders an optional
 * uppercase eyebrow, a bold title, a muted description, and a right-aligned
 * actions slot (typically the primary CTA button). Use `children` for an
 * inline filter/toolbar row beneath the title block.
 */
export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  className,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  eyebrow?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 sm:gap-6 lg:flex-row lg:items-end lg:justify-between',
        className,
      )}
    >
      <div className="min-w-0 space-y-2.5">
        {eyebrow && (
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">{eyebrow}</p>
        )}
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl lg:text-[2rem]">
          {title}
        </h1>
        {description && (
          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{description}</p>
        )}
        {children}
      </div>
      {actions && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto lg:justify-end">
          {actions}
        </div>
      )}
    </div>
  );
}
