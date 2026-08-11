import { type Result, err, ok } from '../types/common';

/**
 * Convert a Money (paise as bigint) or rupee number/string to Indian-style
 * amount in words.
 *
 * Format:
 *   "Rupees Twelve Lakhs Thirty-Four Thousand Five Hundred Sixty-Seven and Eighty-Nine Paise Only"
 *
 * Conventions:
 *   - Title case ("Twelve Lakhs Thirty-Four")
 *   - Lakh / Crore notation, not Million / Billion
 *   - "Paise" suffix only when paise component > 0
 *   - Hyphenate compound numbers (Twenty-One, Forty-Two, etc.)
 */

const ONES: readonly string[] = [
  'Zero',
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

const TENS: readonly string[] = [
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

/** Convert a non-negative integer < 100 to words. */
function below100(n: number): string {
  if (n < 20) return ONES[n] ?? '';
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  if (ones === 0) return TENS[tens] ?? '';
  return `${TENS[tens]}-${ONES[ones]}`;
}

/** Convert a non-negative integer < 1000 to words. */
function below1000(n: number): string {
  if (n < 100) return below100(n);
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const head = `${ONES[hundreds]} Hundred`;
  return rest === 0 ? head : `${head} ${below100(rest)}`;
}

/**
 * Convert non-negative bigint rupees to Indian-words (no "Rupees " prefix).
 */
export function rupeesBigintToWords(rupees: bigint): string {
  if (rupees < 0n) throw new RangeError('rupeesBigintToWords: negative');
  if (rupees === 0n) return 'Zero';

  const parts: string[] = [];
  const crore = rupees / 10000000n;
  const afterCrore = rupees % 10000000n;
  const lakh = afterCrore / 100000n;
  const afterLakh = afterCrore % 100000n;
  const thousand = afterLakh / 1000n;
  const rest = Number(afterLakh % 1000n);

  if (crore > 0n) {
    parts.push(`${rupeesBigintToWords(crore)} Crore`);
  }
  if (lakh > 0n) {
    parts.push(`${below100(Number(lakh))} Lakh`);
  }
  if (thousand > 0n) {
    parts.push(`${below100(Number(thousand))} Thousand`);
  }
  if (rest > 0) {
    parts.push(below1000(rest));
  }

  return parts.join(' ');
}

/**
 * Convert a Money paise bigint to "Rupees ... and ... Paise Only" form.
 *
 * @param paise - bigint paise (Money internal). Negative values are reflected
 *                with a leading "Negative ".
 */
export function amountInWordsFromPaise(paise: bigint): string {
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const rupees = abs / 100n;
  const paiseRem = Number(abs % 100n);

  const rupeeWords = rupeesBigintToWords(rupees);
  const head = `Rupees ${rupeeWords}`;
  const body = paiseRem > 0 ? `${head} and ${below100(paiseRem)} Paise Only` : `${head} Only`;
  return negative ? `Negative ${body}` : body;
}

/** Convenience: from rupees number (banker's rounded to paise). */
export function amountInWordsFromRupees(rupees: number): Result<string, string> {
  if (!Number.isFinite(rupees)) return err('rupees must be finite');
  const paise = BigInt(Math.round(rupees * 100));
  return ok(amountInWordsFromPaise(paise));
}
