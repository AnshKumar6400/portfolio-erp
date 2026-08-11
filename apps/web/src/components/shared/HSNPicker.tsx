'use client';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import * as React from 'react';

/**
 * HSN/SAC code picker — Phase-1 typeahead over Caropet defaults.
 * Phase-2 wires the GST e-invoice HSN master via @rapidcircuitry/gst.
 */
const FALLBACK_CODES: Array<{ code: string; description: string }> = [
  { code: '85340000', description: 'PCB bare board' },
  { code: '85371000', description: 'PCB assembly / boards with components' },
  { code: '85423900', description: 'Electronic components (ICs, modules)' },
  { code: '998314', description: 'IT design / development / consulting' },
  { code: '998739', description: 'Manufacturing support services' },
];

interface HSNPickerProps {
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
}

export function HSNPicker({
  value,
  onValueChange,
  placeholder = 'HSN / SAC',
  className,
  id,
}: HSNPickerProps) {
  const [query, setQuery] = React.useState(value);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => setQuery(value), [value]);

  const matches = React.useMemo(() => {
    if (!query) return FALLBACK_CODES;
    const q = query.toLowerCase();
    return FALLBACK_CODES.filter(
      (c) => c.code.includes(q) || c.description.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <div className={cn('relative', className)}>
      <Input
        id={id}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          onValueChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        inputMode="numeric"
        className="font-mono"
      />
      {open && matches.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border bg-popover shadow-lg">
          {matches.slice(0, 8).map((m) => (
            <li key={m.code}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent"
                onClick={() => {
                  onValueChange(m.code);
                  setQuery(m.code);
                  setOpen(false);
                }}
              >
                <span className="font-mono">{m.code}</span>
                <span className="truncate text-xs text-muted-foreground">{m.description}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
