'use client';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import * as React from 'react';

interface AmountInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'value'> {
  value: number | string | null | undefined;
  onValueChange: (value: number | null) => void;
  decimals?: number;
}

/** Indian-rupee aware numeric input. Prefixes ₹, parses to plain number for callers. */
export function AmountInput({
  value,
  onValueChange,
  decimals = 2,
  className,
  ...rest
}: AmountInputProps) {
  const [text, setText] = React.useState(() => formatForEdit(value, decimals));

  React.useEffect(() => {
    setText(formatForEdit(value, decimals));
  }, [value, decimals]);

  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">
        ₹
      </span>
      <Input
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          const cleaned = next.replace(/[^\d.\-]/g, '');
          if (cleaned === '' || cleaned === '-') {
            onValueChange(null);
            return;
          }
          const num = Number.parseFloat(cleaned);
          onValueChange(Number.isNaN(num) ? null : num);
        }}
        onBlur={() => setText(formatForEdit(value, decimals))}
        className={cn('pl-7 text-right tabular-nums', className)}
        {...rest}
      />
    </div>
  );
}

function formatForEdit(v: number | string | null | undefined, decimals: number): string {
  if (v === null || v === undefined || v === '') return '';
  const num = typeof v === 'string' ? Number.parseFloat(v) : v;
  if (Number.isNaN(num)) return '';
  return num.toFixed(decimals);
}
