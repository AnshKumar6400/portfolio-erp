'use client';

import * as React from 'react';
import { cn } from '../cn';
import { Input } from '../primitives/input';
import { formatPaiseToINR, parseRupeesToPaise } from '../utils/formatINR';

interface AmountInputProps {
  /** Current value in paise (bigint) */
  value: bigint;
  /** Called with new value in paise whenever the user commits a change (on blur) */
  onChange: (paise: bigint) => void;
  /** Called on every keystroke with raw string (for controlled display) */
  onInputChange?: (raw: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  name?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

/**
 * AmountInput — ₹ currency input.
 *
 * Internally stores/emits paise as bigint to avoid float errors.
 * - While typing: shows raw user input so they can type freely.
 * - On blur: formats to "1,23,456.78" (en-IN, no ₹ in field) and calls onChange with paise bigint.
 * - Accepts paise bigint as value prop; display converts to rupees string.
 * - ₹ prefix rendered as start adornment (non-interactive).
 *
 * @example
 * <AmountInput value={paiseState} onChange={setPaiseState} />
 */
export function AmountInput({
  value,
  onChange,
  onInputChange,
  placeholder = '0.00',
  disabled = false,
  className,
  id,
  name,
  'aria-label': ariaLabel = 'Amount in rupees',
  'aria-describedby': ariaDescribedBy,
}: AmountInputProps) {
  const [displayValue, setDisplayValue] = React.useState(() =>
    formatPaiseToINR(value, { showSymbol: false }),
  );
  const [isFocused, setIsFocused] = React.useState(false);

  React.useEffect(() => {
    if (!isFocused) {
      setDisplayValue(formatPaiseToINR(value, { showSymbol: false }));
    }
  }, [value, isFocused]);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
    e.currentTarget.select();
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.currentTarget.value;
    setDisplayValue(raw);
    onInputChange?.(raw);
  };

  const handleBlur = () => {
    setIsFocused(false);
    const parsed = parseRupeesToPaise(displayValue);
    const next = parsed ?? 0n;
    onChange(next);
    setDisplayValue(formatPaiseToINR(next, { showSymbol: false }));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    }
  };

  return (
    <Input
      id={id}
      name={name}
      type="text"
      inputMode="decimal"
      value={displayValue}
      placeholder={placeholder}
      disabled={disabled}
      className={cn('text-right tabular-nums font-mono', className)}
      startAdornment={<span aria-hidden="true">₹</span>}
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    />
  );
}
