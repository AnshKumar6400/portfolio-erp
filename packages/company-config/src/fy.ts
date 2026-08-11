import type { FyString } from './types.js';

/**
 * Returns the fiscal year string for a given date, based on the Indian
 * April–March fiscal year. The year rolls over on 1 April.
 *
 * @param date - The date to evaluate.
 * @returns A fiscal year string in "YYYY-YY" format, e.g. "2026-27".
 *
 * @example
 * fyOf(new Date('2026-04-01')) // => "2026-27"
 * fyOf(new Date('2027-03-31')) // => "2026-27"
 * fyOf(new Date('2027-04-01')) // => "2027-28"
 */
export function fyOf(date: Date): FyString {
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1-indexed

  // FY starts in April (month 4). Before April → previous calendar year's FY.
  const fyStartYear = month >= 4 ? year : year - 1;
  const fyEndYear = fyStartYear + 1;

  // Produce "YYYY-YY" — the last two digits of the end year.
  const endSuffix = String(fyEndYear).slice(-2);
  return `${fyStartYear}-${endSuffix}` as FyString;
}

/**
 * Returns the fiscal year string for today's date.
 *
 * @returns The current fiscal year as "YYYY-YY".
 */
export function currentFy(): FyString {
  return fyOf(new Date());
}

/**
 * Converts a fiscal year string to a human-readable label.
 *
 * @param fy - A fiscal year string like "2026-27".
 * @returns A display string like "FY 2026–27".
 */
export function fyToString(fy: FyString): string {
  return `FY ${fy.replace('-', '–')}`;
}

/**
 * Checks whether a given date falls within a specific fiscal year.
 *
 * @param date - The date to check.
 * @param fy - The fiscal year string to check against (e.g. "2026-27").
 * @returns `true` if the date is within the fiscal year.
 */
export function isInFy(date: Date, fy: FyString): boolean {
  return fyOf(date) === fy;
}

/**
 * Returns the start date (1 April) and end date (31 March) of a given FY.
 *
 * @param fy - A fiscal year string like "2026-27".
 * @returns An object with `start` and `end` Date objects.
 */
export function fyDateRange(fy: FyString): { readonly start: Date; readonly end: Date } {
  const parts = fy.split('-');
  const startYear = Number(parts[0]);
  if (Number.isNaN(startYear)) {
    throw new RangeError(`Invalid fiscal year string: "${fy}"`);
  }
  return Object.freeze({
    start: new Date(startYear, 3, 1), // April 1, local time
    end: new Date(startYear + 1, 2, 31, 23, 59, 59, 999), // March 31 end-of-day
  });
}
