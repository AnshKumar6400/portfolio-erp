import { type Money, asMoney } from '../types/common';

/**
 * Money utilities. Internal representation is paise as `bigint` — never float.
 *
 * Conversions:
 *   1 INR  = 100 paise
 *   Rs 1.50  = 150n (paise)
 *   Rs 0.005 = rounds to 1 paisa via banker's rounding
 */

/** Construct Money from a rupee number (e.g. 1234.56). Banker's rounding to paise. */
export function fromRupees(rupees: number): Money {
  if (!Number.isFinite(rupees)) {
    throw new TypeError(`fromRupees: not finite: ${rupees}`);
  }
  const paiseFloat = rupees * 100;
  const rounded = bankersRound(paiseFloat);
  return asMoney(BigInt(rounded));
}

/** Construct Money from a string like "1234.56". Validates strictly. */
export function fromRupeeString(s: string): Money {
  const trimmed = s.trim().replace(/,/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(trimmed)) {
    throw new TypeError(`fromRupeeString: invalid format: ${s}`);
  }
  const negative = trimmed.startsWith('-');
  const abs = negative ? trimmed.slice(1) : trimmed;
  const [whole, frac = ''] = abs.split('.');
  const paddedFrac = `${frac}00`.slice(0, 2);
  const paise = BigInt(whole ?? '0') * 100n + BigInt(paddedFrac);
  return asMoney(negative ? -paise : paise);
}

/** Construct Money directly from paise as bigint or number. */
export function fromPaise(paise: bigint | number): Money {
  return asMoney(typeof paise === 'bigint' ? paise : BigInt(paise));
}

/** Add two Money values (returns new Money — immutable). */
export function add(a: Money, b: Money): Money {
  return asMoney(a + b);
}

/** Subtract b from a (returns new Money). */
export function sub(a: Money, b: Money): Money {
  return asMoney(a - b);
}

/** Multiply Money by an integer scalar. For tax-rate use `mulRate`. */
export function mul(a: Money, scalar: bigint | number): Money {
  return asMoney(a * (typeof scalar === 'bigint' ? scalar : BigInt(scalar)));
}

/**
 * Multiply Money by a percentage (e.g. 18 for 18%) and round to paise.
 * Uses basis points (×10000) internally to avoid floats.
 *
 * Example: mulRate(150n, 18) where 150n = Rs 1.50 -> 27n (Rs 0.27 = 18% GST)
 */
export function mulRate(a: Money, ratePercent: number): Money {
  if (!Number.isFinite(ratePercent)) {
    throw new TypeError(`mulRate: not finite: ${ratePercent}`);
  }
  const bp = BigInt(Math.round(ratePercent * 100));
  const product = a * bp;
  return asMoney(divRoundBankers(product, 10000n));
}

/** Divide bigint with banker's rounding (round-half-to-even). */
export function divRoundBankers(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new RangeError('divRoundBankers: divide by zero');
  }
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const q = n / d;
  const r = n - q * d;
  const twiceR = r * 2n;
  let rounded: bigint;
  if (twiceR < d) {
    rounded = q;
  } else if (twiceR > d) {
    rounded = q + 1n;
  } else {
    rounded = q % 2n === 0n ? q : q + 1n;
  }
  return negative ? -rounded : rounded;
}

/** Banker's rounding (round-half-to-even) of a float to nearest integer. */
export function bankersRound(n: number): number {
  if (!Number.isFinite(n)) {
    throw new TypeError(`bankersRound: not finite: ${n}`);
  }
  const floor = Math.floor(n);
  const diff = n - floor;
  if (diff < 0.5) return floor;
  if (diff > 0.5) return floor + 1;
  return floor % 2 === 0 ? floor : floor + 1;
}

/** Convert Money back to rupees as a number. May lose precision over ~9e13 paise. */
export function toRupees(m: Money): number {
  return Number(m) / 100;
}

/** Convert Money to a paise bigint (raw). */
export function toPaise(m: Money): bigint {
  return m as unknown as bigint;
}

/**
 * Format Money as Indian-locale INR string with Rs symbol.
 * Uses Indian digit grouping: ##,##,##,###.##
 * E.g. 12345678n -> "Rs 1,23,456.78"
 */
export function formatINR(m: Money, options: { symbol?: boolean } = {}): string {
  const showSymbol = options.symbol ?? true;
  const paise = m as unknown as bigint;
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const wholeStr = (abs / 100n).toString();
  const fracStr = (abs % 100n).toString().padStart(2, '0');
  const grouped = groupIndian(wholeStr);
  const body = `${grouped}.${fracStr}`;
  const signed = negative ? `-${body}` : body;
  return showSymbol ? `₹${signed}` : signed;
}

/** Group digits in Indian style: last 3, then groups of 2. */
function groupIndian(numStr: string): string {
  if (numStr.length <= 3) return numStr;
  const last3 = numStr.slice(-3);
  const rest = numStr.slice(0, -3);
  const restGrouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${restGrouped},${last3}`;
}

/** Parse a "Rs 1,23,456.78" or "1234.56" style string to Money. Strips Rs / INR / commas. */
export function parseINR(s: string): Money {
  const stripped = s.trim().replace(/^₹/, '').replace(/^INR/i, '').trim().replace(/,/g, '');
  return fromRupeeString(stripped);
}

/** Compare two Money values. Returns -1, 0, or 1. */
export function cmp(a: Money, b: Money): -1 | 0 | 1 {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export const zero = (): Money => asMoney(0n);
export const isZero = (m: Money): boolean => m === 0n;
export const isNegative = (m: Money): boolean => m < 0n;
