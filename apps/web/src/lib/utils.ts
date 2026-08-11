import { type ClassValue, clsx } from 'clsx';
import { format } from 'date-fns';
import { twMerge } from 'tailwind-merge';

/** shadcn/ui className merger. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Format INR using en-IN locale (lakh / crore grouping). */
export function formatINR(
  amount: number | string | null | undefined,
  opts: { withSymbol?: boolean; decimals?: number } = {},
): string {
  const { withSymbol = true, decimals = 2 } = opts;
  if (amount === null || amount === undefined || amount === '') {
    return withSymbol ? '₹0.00' : '0.00';
  }
  const num = typeof amount === 'string' ? Number(amount) : amount;
  if (Number.isNaN(num)) return withSymbol ? '₹—' : '—';

  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);

  return withSymbol ? `₹${formatted}` : formatted;
}

/** dd MMM yyyy — Caropet display convention. */
export function formatDate(date: Date | string | number | null | undefined): string {
  if (!date) return '—';
  const d = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '—';
  return format(d, 'dd MMM yyyy');
}

/** ISO yyyy-MM-dd for form fields and DB writes. */
export function toISODate(date: Date | string | number | null | undefined): string | null {
  if (!date) return null;
  const d = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return null;
  return format(d, 'yyyy-MM-dd');
}

/** Convert any number to Indian-style words for invoice 'amount in words'. */
export function amountInWordsIndian(amount: number): string {
  if (!Number.isFinite(amount)) return '';
  if (amount === 0) return 'Zero Rupees Only';

  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];

  const twoDigit = (n: number): string => {
    if (n < 20) return ones[n] ?? '';
    const t = Math.floor(n / 10);
    const o = n % 10;
    return o ? `${tens[t]} ${ones[o]}` : (tens[t] ?? '');
  };

  const threeDigit = (n: number): string => {
    const h = Math.floor(n / 100);
    const r = n % 100;
    const parts: string[] = [];
    if (h > 0) parts.push(`${ones[h]} Hundred`);
    if (r > 0) parts.push(twoDigit(r));
    return parts.join(' ');
  };

  const negative = amount < 0;
  const abs = Math.abs(amount);
  const rupees = Math.floor(abs);
  const paise = Math.round((abs - rupees) * 100);

  let result = '';
  let n = rupees;

  const crore = Math.floor(n / 10_000_000);
  n = n % 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n = n % 100_000;
  const thousand = Math.floor(n / 1000);
  n = n % 1000;
  const hundred = n;

  if (crore) result += `${threeDigit(crore)} Crore `;
  if (lakh) result += `${twoDigit(lakh)} Lakh `;
  if (thousand) result += `${twoDigit(thousand)} Thousand `;
  if (hundred) result += `${threeDigit(hundred)} `;

  result = result.trim() ? `${result.trim()} Rupees` : 'Zero Rupees';
  if (paise > 0) result += ` and ${twoDigit(paise)} Paise`;
  result += ' Only';

  return negative ? `Minus ${result}` : result;
}
