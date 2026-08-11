'use client';

import { Check, ChevronsUpDown } from 'lucide-react';
import * as React from 'react';
import { cn } from '../cn';
import { Button } from '../primitives/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '../primitives/command';
import { Popover, PopoverContent, PopoverTrigger } from '../primitives/popover';

export interface HSNEntry {
  code: string;
  description: string;
  gstRate?: number;
}

/** Common HSN/SAC codes for Rapid Circuitry — extend with gst package catalog */
const DEFAULT_CATALOG: HSNEntry[] = [
  { code: '85340000', description: 'PCB Bare Board', gstRate: 18 },
  { code: '85371000', description: 'PCB Assembly / EMS', gstRate: 18 },
  { code: '85423900', description: 'Electronic Components (ICs)', gstRate: 18 },
  { code: '85044000', description: 'Static Converters / Power Supplies', gstRate: 18 },
  { code: '85176200', description: 'Wireless / IoT Modules', gstRate: 18 },
  { code: '998314', description: 'IT Design & Development Services (SAC)', gstRate: 18 },
  { code: '998739', description: 'Manufacturing Support Services (SAC)', gstRate: 18 },
];

interface HSNPickerProps {
  value: string;
  onChange: (code: string, entry: HSNEntry | null) => void;
  catalog?: HSNEntry[];
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  className?: string;
}

/**
 * HSNPicker — combobox that searches an HSN/SAC code catalog.
 * Emits the code string and the full HSNEntry on selection.
 *
 * @example
 * <HSNPicker value={hsnCode} onChange={(code, entry) => setCode(code)} />
 */
export function HSNPicker({
  value,
  onChange,
  catalog = DEFAULT_CATALOG,
  placeholder = 'Search HSN / SAC code…',
  disabled = false,
  id,
  'aria-label': ariaLabel = 'HSN / SAC Code',
  className,
}: HSNPickerProps) {
  const [open, setOpen] = React.useState(false);

  const selectedEntry = catalog.find((e) => e.code === value) ?? null;
  const displayLabel = selectedEntry
    ? `${selectedEntry.code} — ${selectedEntry.description}`
    : value || 'Select HSN / SAC code';

  const handleSelect = (code: string) => {
    const isDeselect = code === value;
    onChange(
      isDeselect ? '' : code,
      isDeselect ? null : (catalog.find((e) => e.code === code) ?? null),
    );
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          role="combobox"
          disabled={disabled}
          className={cn(
            'w-full justify-between font-normal',
            !value && 'text-muted-foreground',
            className,
          )}
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="listbox"
        >
          <span className="truncate">{displayLabel}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[420px] p-0" align="start">
        <Command>
          <CommandInput placeholder={placeholder} />
          <CommandList>
            <CommandEmpty>No HSN / SAC code found.</CommandEmpty>
            <CommandGroup>
              {catalog.map((entry) => (
                <CommandItem
                  key={entry.code}
                  value={`${entry.code} ${entry.description}`}
                  onSelect={() => handleSelect(entry.code)}
                >
                  <Check
                    className={cn(
                      'mr-2 h-4 w-4',
                      value === entry.code ? 'opacity-100' : 'opacity-0',
                    )}
                    aria-hidden="true"
                  />
                  <span className="font-mono mr-2">{entry.code}</span>
                  <span className="truncate text-muted-foreground">{entry.description}</span>
                  {entry.gstRate !== undefined && (
                    <span className="ml-auto text-xs text-muted-foreground shrink-0">
                      {entry.gstRate}%
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
