import { cn } from '../cn';
import { formatPaiseToINR, formatRupeesToINR } from '../utils/formatINR';

interface AmountDisplayProps {
  /** Amount in paise (bigint) — preferred for accuracy */
  paise?: bigint;
  /** Amount in rupees (number) — use only when paise is unavailable */
  rupees?: number;
  /** Show ₹ symbol (default: true) */
  showSymbol?: boolean;
  /** Additional CSS classes */
  className?: string;
  /** Semantic variant for colour coding */
  variant?: 'default' | 'positive' | 'negative' | 'muted';
  /** HTML element to render (default: span) */
  as?: 'span' | 'p' | 'div' | 'td' | 'dd';
}

/**
 * AmountDisplay — Server-Component-friendly ₹ display.
 * Accepts paise (bigint) or rupees (number); formats with en-IN locale.
 *
 * @example
 * <AmountDisplay paise={1234567n} />  // ₹12,345.67
 * <AmountDisplay rupees={12345.67} variant="positive" />
 */
export function AmountDisplay({
  paise,
  rupees,
  showSymbol = true,
  className,
  variant = 'default',
  as: Tag = 'span',
}: AmountDisplayProps) {
  const formatted =
    paise !== undefined
      ? formatPaiseToINR(paise, { showSymbol })
      : rupees !== undefined
        ? formatRupeesToINR(rupees, { showSymbol })
        : showSymbol
          ? '₹0.00'
          : '0.00';

  return (
    <Tag
      className={cn(
        'tabular-nums font-mono',
        variant === 'positive' && 'text-success',
        variant === 'negative' && 'text-destructive',
        variant === 'muted' && 'text-muted-foreground',
        className,
      )}
      aria-label={formatted}
    >
      {formatted}
    </Tag>
  );
}
