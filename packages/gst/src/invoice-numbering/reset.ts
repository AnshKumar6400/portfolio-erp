import { type Result, err, ok } from '../types/common';

/**
 * Indian fiscal year runs Apr 1 -> Mar 31.
 * FY format: 'YYYY-YY' where YY is the next year's last two digits.
 */

const FY_REGEX = /^\d{4}-\d{2}$/;
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Compute the FY string for a given ISO date. */
export function fyForDate(isoDate: string): Result<string, string> {
  const m = ISO_DATE_REGEX.exec(isoDate);
  if (!m) return err(`invalid ISO date: ${isoDate}`);
  const year = Number.parseInt(m[1] ?? '0', 10);
  const month = Number.parseInt(m[2] ?? '0', 10);
  if (!Number.isFinite(year) || month < 1 || month > 12) {
    return err(`invalid ISO date: ${isoDate}`);
  }
  const startYear = month >= 4 ? year : year - 1;
  const endYY = ((startYear + 1) % 100).toString().padStart(2, '0');
  return ok(`${startYear}-${endYY}`);
}

/** Compute the *next* FY after a given one. */
export function nextFy(fy: string): Result<string, string> {
  if (!FY_REGEX.test(fy)) return err(`invalid FY: ${fy}`);
  const start = Number.parseInt(fy.slice(0, 4), 10);
  const newStart = start + 1;
  const endYY = ((newStart + 1) % 100).toString().padStart(2, '0');
  return ok(`${newStart}-${endYY}`);
}

/** Determine whether the sequence should reset given a date and last-issued FY. */
export function resetForNewFy(
  lastFy: string,
  asOfIsoDate: string,
): Result<{ shouldReset: boolean; targetFy: string }, string> {
  const target = fyForDate(asOfIsoDate);
  if (!target.ok) return target;
  return ok({ shouldReset: target.value !== lastFy, targetFy: target.value });
}
