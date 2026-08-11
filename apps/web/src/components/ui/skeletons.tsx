import { cn } from '@/lib/utils';

/** Single shimmering placeholder bar. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-muted', className)} />;
}

/** Page-header placeholder (eyebrow + title + description). */
export function HeaderSkeleton() {
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-72" />
      </div>
      <Skeleton className="h-9 w-32" />
    </div>
  );
}

/** Grid of metric-tile placeholders. */
export function StatGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: count }, (_, i) => `stat-${i}`).map((k) => (
        <div key={k} className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="mt-3 h-7 w-28" />
          <Skeleton className="mt-2 h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

/** Card-shell table placeholder with a header row and N body rows. */
export function TableSkeleton({ rows = 6, cols = 4 }: { rows?: number; cols?: number }) {
  const colKeys = Array.from({ length: cols }, (_, i) => `c-${i}`);
  const rowKeys = Array.from({ length: rows }, (_, i) => `r-${i}`);
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <div className="flex gap-4 border-b border-border bg-muted/60 px-4 py-3">
        {colKeys.map((k) => (
          <Skeleton key={k} className="h-3 flex-1" />
        ))}
      </div>
      <div className="divide-y divide-border">
        {rowKeys.map((rk) => (
          <div key={rk} className="flex items-center gap-4 px-4 py-3.5">
            {colKeys.map((ck) => (
              <Skeleton key={ck} className="h-4 flex-1" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Generic list-page skeleton: header + table. The default app route fallback. */
export function PageSkeleton() {
  return (
    <div className="space-y-6">
      <HeaderSkeleton />
      <TableSkeleton />
    </div>
  );
}
