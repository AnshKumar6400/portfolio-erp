'use client';

import type { WarehouseRow } from '@/server/queries/inventory';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

// bg-background + text-foreground (not bg-transparent) so Chromium paints the
// native option popup with a real themed surface in dark mode; the [&>option]
// tokens keep options readable on browsers that honour option styling.
const SELECT_CLASS =
  'h-9 rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring [&>option]:bg-popover [&>option]:text-popover-foreground';

/** URL-driven location filter for the inventory list. */
export function LocationFilter({
  warehouses,
  selected,
}: {
  warehouses: WarehouseRow[];
  selected: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  if (warehouses.length === 0) return null;

  function onChange(value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set('location', value);
    else next.delete('location');
    router.replace(next.toString() ? `${pathname}?${next.toString()}` : pathname);
  }

  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Location</span>
      <select className={SELECT_CLASS} value={selected} onChange={(e) => onChange(e.target.value)}>
        <option value="">All locations</option>
        {warehouses.map((w) => (
          <option key={w.id} value={w.id}>
            {w.code} · {w.name}
          </option>
        ))}
      </select>
    </label>
  );
}
