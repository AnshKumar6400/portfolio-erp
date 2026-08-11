import type * as React from 'react';
import { cn } from '../cn';
import { Button } from '../primitives/button';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface EmptyStateAction {
  label: string;
  onClick: () => void;
  variant?: 'default' | 'outline' | 'ghost' | 'brand';
}

export interface EmptyStateProps {
  /** Lucide (or any) icon component. Rendered at 32×32 inside a 64×64 muted circle. */
  icon?: React.ElementType;
  title: string;
  description?: string;
  /** Up to two CTA buttons. First defaults to 'brand', second to 'outline'. */
  actions?: EmptyStateAction[];
  className?: string;
}

// ---------------------------------------------------------------------------
// EmptyState
// ---------------------------------------------------------------------------
/**
 * EmptyState — zero-content placeholder for lists, tables, and data views.
 *
 * Server-Component-friendly (no 'use client'). Renders a dashed border card
 * with optional icon, title, description, and action buttons.
 *
 * @example
 * <EmptyState
 *   icon={FileText}
 *   title="No invoices yet"
 *   description="Create your first invoice to get started."
 *   actions={[
 *     { label: 'New Invoice', onClick: handleCreate, variant: 'brand' },
 *   ]}
 * />
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  actions,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border bg-muted/30 px-6 py-16 text-center',
        className,
      )}
      role="status"
      aria-label={title}
    >
      {Icon && (
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
          <Icon className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
        </div>
      )}

      <div className="space-y-1.5">
        <h3 className="text-base font-semibold leading-none tracking-tight">{title}</h3>
        {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      </div>

      {actions && actions.length > 0 && (
        <div className="flex flex-col gap-2 sm:flex-row">
          {actions.map((action, i) => (
            <Button
              key={action.label}
              variant={action.variant ?? (i === 0 ? 'brand' : 'outline')}
              onClick={action.onClick}
            >
              {action.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
