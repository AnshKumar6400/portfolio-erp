import { type Result, err, ok } from '../types/common';

/**
 * MSME payment clock per s.15-16 of MSMED Act 2006 (and amendments via
 * Income-tax s.43B(h) effective FY 2024-25):
 *
 *   - If buyer agreement specifies a written term > 45 days, that term is
 *     legally invalid; max enforceable term is 45 days.
 *   - If no agreement: due in 15 days.
 *   - We model the universal cap of 45 days from invoice acceptance date.
 *   - Overdue interest: 3x bank rate, compounded monthly (as per Act).
 *
 * Disallowance under s.43B(h): if not paid within 45 days (or per the agreed
 * period if shorter), the expense is disallowed in current FY and allowed in
 * the FY of actual payment.
 */

export interface MsmePaymentInput {
  /** Invoice acceptance date as ISO YYYY-MM-DD. */
  acceptanceDateIso: string;
  /** Agreed payment term in days. Capped at 45. Default 45 if absent. */
  agreedDays?: number;
  /** Date as of which we compute, ISO YYYY-MM-DD. */
  asOfIso: string;
  /** Invoice amount in rupees. */
  invoiceAmount: number;
  /** RBI bank rate (percent) — interest accrues at 3x this rate. */
  bankRatePercent: number;
}

export interface MsmePaymentResult {
  dueDateIso: string;
  daysOverdue: number;
  isOverdue: boolean;
  /** s.43B(h) disallowance flag. */
  disallowanceTriggered: boolean;
  /** Penal interest accrued in rupees. 0 if not overdue. */
  interestAccrued: number;
  /** Compounding frequency description. */
  rationale: string;
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseIso(iso: string): Date | null {
  if (!ISO_DATE_REGEX.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function daysBetween(a: Date, b: Date): number {
  const ms = b.getTime() - a.getTime();
  return Math.floor(ms / 86400000);
}

function addDays(d: Date, days: number): Date {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + days);
  return r;
}

function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function computeMsmePaymentClock(
  input: MsmePaymentInput,
): Result<MsmePaymentResult, string> {
  const acceptance = parseIso(input.acceptanceDateIso);
  if (!acceptance) return err(`acceptanceDateIso invalid: ${input.acceptanceDateIso}`);
  const asOf = parseIso(input.asOfIso);
  if (!asOf) return err(`asOfIso invalid: ${input.asOfIso}`);
  if (input.invoiceAmount < 0) return err('invoiceAmount must be >= 0');
  if (input.bankRatePercent < 0) return err('bankRatePercent must be >= 0');

  const agreed = Math.min(45, Math.max(0, input.agreedDays ?? 45));
  const dueDate = addDays(acceptance, agreed);
  const daysOverdue = Math.max(0, daysBetween(dueDate, asOf));
  const isOverdue = daysOverdue > 0;

  const monthlyRate = (input.bankRatePercent * 3) / 100 / 12;
  const monthsOverdue = daysOverdue / 30;
  const interestAccrued =
    isOverdue && monthlyRate > 0
      ? Math.round(input.invoiceAmount * ((1 + monthlyRate) ** monthsOverdue - 1) * 100) / 100
      : 0;

  return ok({
    dueDateIso: toIso(dueDate),
    daysOverdue,
    isOverdue,
    disallowanceTriggered: isOverdue,
    interestAccrued,
    rationale: isOverdue
      ? `overdue ${daysOverdue} days; interest at ${input.bankRatePercent * 3}% p.a. compounded monthly`
      : `within ${agreed}-day window`,
  });
}
