/**
 * Indian Rupee formatting utilities.
 *
 * All monetary values are stored internally as paise (bigint) to avoid
 * floating-point errors. Display functions convert paise → rupees for rendering.
 */

/** Format paise (bigint) as Indian rupee display string — e.g., "₹1,23,456.78" */
export function formatPaiseToINR(paise: bigint, options?: { showSymbol?: boolean }): string {
  const { showSymbol = true } = options ?? {};
  const rupees = Number(paise) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    style: showSymbol ? 'currency' : 'decimal',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
  return formatted;
}

/** Format a rupee float/number as Indian currency string */
export function formatRupeesToINR(amount: number, options?: { showSymbol?: boolean }): string {
  const { showSymbol = true } = options ?? {};
  return new Intl.NumberFormat('en-IN', {
    style: showSymbol ? 'currency' : 'decimal',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Parse a rupee string input (user typed) into paise bigint.
 * Strips ₹, commas, whitespace — then multiplies by 100 and rounds.
 * Returns null if the input is not a valid number.
 */
export function parseRupeesToPaise(raw: string): bigint | null {
  const cleaned = raw.replace(/[₹,\s]/g, '');
  const num = Number.parseFloat(cleaned);
  if (Number.isNaN(num)) return null;
  return BigInt(Math.round(num * 100));
}

/**
 * Convert paise bigint to rupees number (for arithmetic display only).
 * Do not use for storage — always keep paise as bigint.
 */
export function paiseToRupees(paise: bigint): number {
  return Number(paise) / 100;
}

/** Convert rupees number to paise bigint */
export function rupeesToPaise(rupees: number): bigint {
  return BigInt(Math.round(rupees * 100));
}

/**
 * Indian number system: amount in words (for invoice footer).
 * Handles up to crores. Input is paise bigint.
 *
 * @example amountInWords(123456789n) → "Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven Rupees and Eighty Nine Paise Only"
 */
export function amountInWords(paise: bigint): string {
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

  function twoDigits(n: number): string {
    if (n < 20) return ones[n] ?? '';
    return (tens[Math.floor(n / 10)] ?? '') + (n % 10 !== 0 ? ` ${ones[n % 10] ?? ''}` : '');
  }

  function threeDigits(n: number): string {
    if (n >= 100) {
      return `${ones[Math.floor(n / 100)] ?? ''} Hundred${n % 100 !== 0 ? ` ${twoDigits(n % 100)}` : ''}`;
    }
    return twoDigits(n);
  }

  const total = Number(paise);
  const rupees = Math.floor(total / 100);
  const paisePart = total % 100;

  if (rupees === 0 && paisePart === 0) return 'Zero Rupees Only';

  const parts: string[] = [];
  let rem = rupees;

  const crore = Math.floor(rem / 10000000);
  rem = rem % 10000000;
  const lakh = Math.floor(rem / 100000);
  rem = rem % 100000;
  const thousand = Math.floor(rem / 1000);
  rem = rem % 1000;

  if (crore > 0) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rem > 0) parts.push(threeDigits(rem));

  let result = `${parts.join(' ')} Rupees`;
  if (paisePart > 0) {
    result += ` and ${twoDigits(paisePart)} Paise`;
  }

  return `${result} Only`;
}
