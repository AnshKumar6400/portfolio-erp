import { type Money, asMoney } from '../types/common';
import { divRoundBankers } from '../utils/money';

/**
 * Indian banker's rounding helpers for tax computation.
 *
 * Rule 11 of CGST Rules: tax amounts are rounded to the nearest rupee for the
 * invoice total, but per-line tax amounts may be retained at paise precision.
 * We default to paise-level rounding using banker's (round-half-to-even).
 */

/** Round Money to the nearest paisa (no-op since Money is integer paise). */
export function roundToPaise(m: Money): Money {
  return m;
}

/** Round Money to the nearest rupee using banker's rounding. */
export function roundToRupee(m: Money): Money {
  const paise = m as unknown as bigint;
  const rounded = divRoundBankers(paise, 100n) * 100n;
  return asMoney(rounded);
}
