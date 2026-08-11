import { cn } from '@/lib/utils';

/**
 * Container-query card grid — the 2026 responsive primitive for KPI / stat-card
 * strips. Columns respond to the grid's OWN available width (via a scoped
 * `@container`), not the viewport, so the count stays correct inside the
 * sidebar-narrowed content area, modals, or any variable-width slot — fixing the
 * classic viewport-vs-container mismatch that media-query grids suffer.
 *
 * The `@container` scope is deliberately tiny (just the grid), so it never
 * becomes a containing block for page-level `position: fixed`/absolute overlays
 * (drag overlays, popovers) — a known pitfall of containment on outer wrappers.
 *
 * Column counts are discrete and capped (1 → 2 → N) to preserve the intended
 * layout rhythm rather than sprawl like `auto-fit`.
 */

const COLS = {
  2: 'grid-cols-1 @md:grid-cols-2',
  3: 'grid-cols-1 @md:grid-cols-2 @3xl:grid-cols-3',
  4: 'grid-cols-1 @md:grid-cols-2 @4xl:grid-cols-4',
} as const;

export function CardGrid({
  children,
  cols = 4,
  className,
}: {
  children: React.ReactNode;
  cols?: keyof typeof COLS;
  className?: string;
}) {
  return (
    <div className="@container">
      <div className={cn('grid gap-4', COLS[cols], className)}>{children}</div>
    </div>
  );
}
