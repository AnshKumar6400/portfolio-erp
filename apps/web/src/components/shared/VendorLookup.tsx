'use client';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import * as React from 'react';

export interface VendorOption {
  id: string;
  legalName: string;
  tradeName?: string | null;
  gstin?: string | null;
}

interface VendorLookupProps {
  options: VendorOption[];
  value: string;
  onSelect: (vendor: VendorOption | null) => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

export function VendorLookup({
  options,
  value,
  onSelect,
  placeholder = 'Search vendor…',
  disabled = false,
  id,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedby,
}: VendorLookupProps) {
  const [query, setQuery] = React.useState(value);
  const [open, setOpen] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(-1);

  React.useEffect(() => {
    setQuery(value);
  }, [value]);

  const filtered = React.useMemo(() => {
    if (!query.trim()) return options.slice(0, 10);
    const q = query.toLowerCase();
    return options
      .filter(
        (v) =>
          v.legalName.toLowerCase().includes(q) ||
          (v.tradeName ?? '').toLowerCase().includes(q) ||
          (v.gstin ?? '').toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [query, options]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: filtered.length and open are intentional re-run triggers (reset highlight when the result set or open state changes), not values read inside the effect.
  React.useEffect(() => {
    setActiveIndex(-1);
  }, [filtered.length, open]);

  function handleSelect(vendor: VendorOption) {
    setQuery(vendor.tradeName ?? vendor.legalName);
    setOpen(false);
    setActiveIndex(-1);
    onSelect(vendor);
  }

  function handleClear() {
    setQuery('');
    setOpen(false);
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
      const sel = filtered[activeIndex];
      if (sel) handleSelect(sel);
    } else if (e.key === 'Escape') {
      setOpen(false);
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
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedby}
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
            aria-label="Clear vendor"
            tabIndex={-1}
          >
            &times;
          </button>
        )}
      </div>

      {open && (
        <ul className="absolute z-20 mt-1 w-full max-h-60 overflow-y-auto rounded-md border bg-popover shadow-lg">
          {filtered.map((v, idx) => (
            <li key={v.id} aria-selected={activeIndex === idx}>
              <button
                type="button"
                className={cn(
                  'flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm hover:bg-accent min-h-[44px] justify-center',
                  activeIndex === idx && 'bg-accent',
                )}
                // Prevent the input's onBlur (which closes the dropdown after
                // 150ms) from firing before the click lands — otherwise on
                // touch/slower devices the list unmounts first and selection
                // never registers. Mirrors the guard on the "New vendor" link.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelect(v)}
              >
                <span className="font-medium">{v.legalName}</span>
                {(v.tradeName || v.gstin) && (
                  <span className="text-xs text-muted-foreground">
                    {v.tradeName && <span>{v.tradeName}</span>}
                    {v.tradeName && v.gstin && ' · '}
                    {v.gstin && <span className="font-mono">{v.gstin}</span>}
                  </span>
                )}
              </button>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">No vendors found</li>
          )}
          <li className="border-t">
            <a
              href="/organizations/new"
              className="flex items-center gap-1.5 px-3 py-2 text-sm text-primary hover:bg-accent"
              onMouseDown={(e) => e.preventDefault()}
            >
              <span className="text-base leading-none">+</span> New vendor
            </a>
          </li>
        </ul>
      )}
    </div>
  );
}
