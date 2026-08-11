import { type Result, err, ok } from '../types/common';
import { type DeducteeKind, TDS_SECTIONS_BY_CODE } from './sections';

/**
 * TDS computation.
 *
 * Inputs use rupees as numbers since TDS is reported and paid in rupees;
 * downstream books still hold paise via Money.
 *
 * Applies s.206AA: PAN missing -> max(rate, 20%).
 * Applies single-payment + aggregate thresholds.
 */

export interface TdsComputeInput {
  /** Section code, e.g. '194C'. */
  section: string;
  /** Payment amount in rupees (this transaction). */
  paymentAmount: number;
  /** Aggregate paid to this vendor in current FY before this payment, in rupees. */
  aggregatePaidThisFy?: number;
  /** Vendor type. */
  deducteeKind: DeducteeKind;
  /** Has the vendor furnished a valid PAN? */
  panAvailable: boolean;
  /** Has the vendor produced a lower-deduction certificate (s.197)? */
  hasLowerDeductionCert?: boolean;
  /** Lower-deduction certificate rate (percent). */
  lowerCertRate?: number;
}

export interface TdsComputeResult {
  /** TDS to deduct now (rupees). */
  tdsAmount: number;
  /** Amount to remit to vendor after TDS (rupees). */
  netPayable: number;
  /** Effective rate applied (percent). */
  rateApplied: number;
  /** Section code applied. */
  sectionApplied: string;
  /** Why this rate was chosen. */
  rationale: string;
  /** False when payment is below threshold and TDS=0. */
  thresholdHit: boolean;
}

export function computeTds(input: TdsComputeInput): Result<TdsComputeResult, string> {
  const section = TDS_SECTIONS_BY_CODE.get(input.section);
  if (!section) return err(`unknown TDS section: ${input.section}`);
  if (input.paymentAmount < 0) return err('paymentAmount must be >= 0');

  const aggregate = (input.aggregatePaidThisFy ?? 0) + input.paymentAmount;

  // singlePaymentThreshold === 0 means "no single-payment threshold for this section"
  // (e.g. 194Q uses aggregate-only). Don't treat that as automatically met.
  const singleHit =
    section.singlePaymentThreshold > 0 && input.paymentAmount > section.singlePaymentThreshold;
  const annualHit = aggregate > section.annualThreshold;
  const thresholdHit = singleHit || annualHit;

  if (!thresholdHit) {
    return ok({
      tdsAmount: 0,
      netPayable: input.paymentAmount,
      rateApplied: 0,
      sectionApplied: section.section,
      rationale: `payment ${input.paymentAmount} below single threshold ${section.singlePaymentThreshold} and aggregate ${aggregate} below annual ${section.annualThreshold}`,
      thresholdHit: false,
    });
  }

  let rate = section.rates[input.deducteeKind];
  if (rate === undefined) {
    return err(`section ${section.section} has no rate defined for ${input.deducteeKind}`);
  }
  let rationale = `${section.section} ${input.deducteeKind} rate ${rate}%`;

  if (input.hasLowerDeductionCert) {
    if (
      typeof input.lowerCertRate !== 'number' ||
      input.lowerCertRate < 0 ||
      input.lowerCertRate > rate
    ) {
      return err('lowerCertRate must be a number in [0, sectionRate]');
    }
    rate = input.lowerCertRate;
    rationale = `s.197 lower-deduction cert at ${rate}% overrides section rate`;
  }

  if (!input.panAvailable) {
    if (rate < 20) {
      rate = 20;
      rationale = 's.206AA PAN missing -> 20% floor';
    }
  }

  const tdsAmount = Math.round(input.paymentAmount * rate * 100) / 10000;
  const netPayable = Math.round((input.paymentAmount - tdsAmount) * 100) / 100;

  return ok({
    tdsAmount,
    netPayable,
    rateApplied: rate,
    sectionApplied: section.section,
    rationale,
    thresholdHit: true,
  });
}
