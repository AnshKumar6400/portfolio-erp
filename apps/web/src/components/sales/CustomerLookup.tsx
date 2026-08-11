'use client';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import * as React from 'react';

export interface CustomerOption {
  id: string;
  legalName: string;
  tradeName?: string | null;
  gstin?: string | null;
  placeOfSupplyStateCode?: string | null;
  primaryEmail?: string | null;
}

interface CustomerLookupProps {
  /** Pre-loaded list. When omitted the component fetches /api/organizations/lookup. */
  options?: CustomerOption[];
  value: string;
  onSelect: (customer: CustomerOption | null) => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

export function CustomerLookup({
  options,
  value,
  onSelect,
  placeholder = 'Search customer…',
  disabled = false,
  id,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
}: CustomerLookupProps) {
  const [query, setQuery] = React.useState(value);
  const [open, setOpen] = React.useState(false);
  const [asyncOptions, setAsyncOptions] = React.useState<CustomerOption[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);

  React.useEffect(() => {
    setQuery(value);
  }, [value]);

  const list = options ?? asyncOptions;

  const filtered = React.useMemo(() => {
    if (!query.trim()) return list.slice(0, 8);
    const q = query.toLowerCase();
    return list
      .filter(
        (c) =>
          c.legalName.toLowerCase().includes(q) ||
          (c.tradeName ?? '').toLowerCase().includes(q) ||
          (c.gstin ?? '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [query, list]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: filtered.length and open are intentional re-run triggers (reset highlight when the result set or open state changes), not values read inside the effect.
  React.useEffect(() => {
    setActiveIndex(-1);
  }, [filtered.length, open]);

  React.useEffect(() => {
    if (options) return;
    if (!query || query.length < 2) return;

    const controller = new AbortController();
    setLoading(true);

    fetch(`/api/customers/lookup?q=${encodeURIComponent(query)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: CustomerOption[]) => setAsyncOptions(data))
      .catch(() => {
        /* aborted or network error */
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [query, options]);

  function handleSelect(customer: CustomerOption) {
    setQuery(customer.legalName);
    setOpen(false);
    setActiveIndex(-1);
    onSelect(customer);
  }

  function handleClear() {
    setQuery('');
    setOpen(false);
    setActiveIndex(-1);
    onSelect(null);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || filtered.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      const selected = filtered[activeIndex];
      if (selected) handleSelect(selected);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  return (
    <div className="relative">
      <div className="relative">
        <Input
          id={id}
          value={query}
          placeholder={placeholder}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedBy}
          aria-invalid={ariaInvalid}
          aria-autocomplete="list"
          aria-expanded={open}
          role="combobox"
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            if (!e.target.value) onSelect(null);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={handleKeyDown}
          className="pr-8"
        />
        {query && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            aria-label="Clear organization selection"
            tabIndex={-1}
          >
            &times;
          </button>
        )}
      </div>

      {open && (filtered.length > 0 || loading || true) && (
        <ul className="absolute z-20 mt-1 w-full max-h-60 overflow-y-auto rounded-md border bg-popover shadow-lg">
          {loading && <li className="px-3 py-2 text-sm text-muted-foreground">Searching…</li>}
          {filtered.map((c, idx) => (
            <li key={c.id} aria-selected={activeIndex === idx}>
              <button
                type="button"
                className={cn(
                  'flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm hover:bg-accent',
                  'min-h-[44px] justify-center',
                  activeIndex === idx && 'bg-accent',
                )}
                onClick={() => handleSelect(c)}
              >
                <span className="font-medium">{c.legalName}</span>
                {(c.tradeName || c.gstin) && (
                  <span className="text-xs text-muted-foreground">
                    {c.tradeName && <span>{c.tradeName}</span>}
                    {c.tradeName && c.gstin && ' · '}
                    {c.gstin && <span className="font-mono">{c.gstin}</span>}
                  </span>
                )}
              </button>
            </li>
          ))}
          <li className="border-t">
            <a
              href="/organizations/new"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3 py-2 text-sm text-primary hover:bg-accent"
              onMouseDown={(e) => e.preventDefault()}
            >
              <span className="text-base leading-none">+</span> New organization
            </a>
          </li>
        </ul>
      )}
    </div>
  );
}
