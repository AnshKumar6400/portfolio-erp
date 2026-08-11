'use client';

import { CalendarDays } from 'lucide-react';
import * as React from 'react';
import { cn } from '../cn';
import { Button } from '../primitives/button';
import { Calendar } from '../primitives/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '../primitives/popover';
import { formatDateInvoice, parseDateInvoice } from '../utils/formatDate';

interface DateInputProps {
  /** ISO date string (yyyy-MM-dd) or Date object */
  value: string | Date | null;
  onChange: (iso: string | null) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  /** Disallow dates before this */
  minDate?: Date;
  /** Disallow dates after this */
  maxDate?: Date;
}

/**
 * DateInput — calendar date picker with dd-MMM-yyyy display (Indian invoice format).
 * Emits ISO yyyy-MM-dd string to parent. Timezone hint: Asia/Kolkata.
 *
 * @example
 * <DateInput value={isoDate} onChange={setIsoDate} />
 */
export function DateInput({
  value,
  onChange,
  placeholder = 'Select date',
  disabled = false,
  className,
  id,
  'aria-label': ariaLabel = 'Date',
  'aria-describedby': ariaDescribedBy,
  minDate,
  maxDate,
}: DateInputProps) {
  const [open, setOpen] = React.useState(false);

  const selectedDate: Date | undefined = React.useMemo(() => {
    if (!value) return undefined;
    if (value instanceof Date) return value;
    const parsed = parseDateInvoice(value);
    return parsed ?? new Date(value);
  }, [value]);

  const displayLabel = selectedDate ? formatDateInvoice(selectedDate) : placeholder;

  const handleSelect = (date: Date | undefined) => {
    if (!date) {
      onChange(null);
    } else {
      const iso = date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      onChange(iso);
    }
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          disabled={disabled}
          className={cn(
            'w-full justify-start text-left font-normal',
            !selectedDate && 'text-muted-foreground',
            className,
          )}
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedBy}
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          <CalendarDays className="mr-2 h-4 w-4" aria-hidden="true" />
          {displayLabel}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selectedDate}
          onSelect={handleSelect}
          disabled={(date) => {
            if (minDate && date < minDate) return true;
            if (maxDate && date > maxDate) return true;
            return false;
          }}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}
