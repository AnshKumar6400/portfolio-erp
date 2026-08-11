'use client';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type * as React from 'react';

/**
 * GSTIN entry with format hint and validation.
 * Final checksum + state-code consistency validation lives in @rapidcircuitry/gst.
 */
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][Z][0-9A-Z]$/;

interface GSTINInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string;
  onValueChange: (value: string) => void;
  showError?: boolean;
}

export function GSTINInput({
  value,
  onValueChange,
  showError = true,
  className,
  ...rest
}: GSTINInputProps) {
  const isInvalid = value.length > 0 && !GSTIN_REGEX.test(value);

  return (
    <div className="space-y-1">
      <Input
        value={value}
        onChange={(e) => onValueChange(e.target.value.toUpperCase())}
        maxLength={15}
        inputMode="text"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="36AAJCC4328F1ZR"
        aria-invalid={isInvalid || undefined}
        className={cn('font-mono uppercase tracking-wide', className)}
        {...rest}
      />
      {showError && isInvalid && (
        <p className="text-xs text-destructive">
          Invalid GSTIN format. Expected 2-digit state code + PAN + entity + Z + check.
        </p>
      )}
    </div>
  );
}

export { GSTIN_REGEX };
