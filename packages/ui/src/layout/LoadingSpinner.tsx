import { Loader2 } from 'lucide-react';
import { cn } from '../cn';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type SpinnerSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_MAP: Record<SpinnerSize, string> = {
  xs: 'h-3 w-3',
  sm: 'h-4 w-4',
  md: 'h-6 w-6',
  lg: 'h-8 w-8',
  xl: 'h-12 w-12',
};

export interface LoadingSpinnerProps {
  size?: SpinnerSize;
  /** Accessible label — also rendered as visible text below the icon. */
  label?: string;
  /** When true, renders a full-viewport centred overlay with blur backdrop. */
  fullPage?: boolean;
  className?: string;
}

// ---------------------------------------------------------------------------
// LoadingSpinner
// ---------------------------------------------------------------------------
/**
 * LoadingSpinner — accessible animated Loader2 spinner.
 *
 * Server-Component-friendly (no 'use client'). The `animate-spin` class is
 * a Tailwind built-in, so no runtime JS is needed for the animation.
 *
 * @example
 * // Inline
 * <LoadingSpinner size="sm" label="Loading invoices…" />
 *
 * // Full-page overlay
 * <LoadingSpinner fullPage label="Processing…" />
 */
export function LoadingSpinner({
  size = 'md',
  label = 'Loading…',
  fullPage = false,
  className,
}: LoadingSpinnerProps) {
  const spinner = (
    <span
      role="status"
      aria-label={label}
      className={cn('inline-flex flex-col items-center justify-center gap-2', className)}
    >
      <Loader2
        className={cn('animate-spin text-[--color-brand-primary]', SIZE_MAP[size])}
        aria-hidden="true"
      />
      {label && <span className="text-sm text-muted-foreground">{label}</span>}
    </span>
  );

  if (fullPage) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
        {spinner}
      </div>
    );
  }

  return spinner;
}

// ---------------------------------------------------------------------------
// SkeletonRows — table / list loading placeholder
// ---------------------------------------------------------------------------
export interface SkeletonRowsProps {
  rows?: number;
  columns?: number;
  className?: string;
}

/**
 * SkeletonRows — animated pulse rows for table and list loading states.
 *
 * @example
 * <SkeletonRows rows={5} columns={4} />
 */
export function SkeletonRows({ rows = 3, columns = 4, className }: SkeletonRowsProps) {
  return (
    <div className={cn('space-y-2', className)} aria-label="Loading content" role="status">
      {Array.from({ length: rows }).map((_, ri) => (
        // Stable keys: content is decorative, row index is safe
        <div key={ri} className="flex gap-3">
          {Array.from({ length: columns }).map((_, ci) => (
            <div
              key={ci}
              className={cn(
                'h-8 flex-1 animate-pulse rounded-md bg-muted',
                ci === 0 && 'max-w-[80px]',
              )}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
