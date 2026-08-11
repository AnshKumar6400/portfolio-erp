import { type Result, err, ok } from '../types/common';

/**
 * Invoice numbering format: {prefix}/{fy}/{seq:padded}
 *   e.g. RC/2026-27/0042
 *
 * Per CGST Rule 46(b): the invoice number must be a unique consecutive serial
 * for the financial year, max 16 chars, alphanumeric (incl. "-" and "/").
 */

export interface NumberingInput {
  /** Document type prefix (e.g. 'RC', 'PI', 'PO'). */
  prefix: string;
  /** Indian fiscal year, e.g. '2026-27'. */
  currentFy: string;
  /** Most recent issued sequence; the next call yields currentSeq+1. */
  currentSeq: number;
  /** Zero-pad width for the sequence (e.g. 4 -> 0042). */
  padding: number;
}

export interface InvoiceNumber {
  full: string;
  prefix: string;
  fy: string;
  seq: number;
  padded: string;
}

const FY_REGEX = /^\d{4}-\d{2}$/;
const PREFIX_REGEX = /^[A-Z][A-Z0-9]{0,5}$/;

/** Compute the next invoice number from current state. */
export function nextInvoiceNumber(input: NumberingInput): Result<InvoiceNumber, string> {
  if (!PREFIX_REGEX.test(input.prefix)) {
    return err(`prefix invalid: ${input.prefix} (must be 1-6 alphanum, start with A-Z)`);
  }
  if (!FY_REGEX.test(input.currentFy)) {
    return err(`currentFy invalid: ${input.currentFy} (expected 'YYYY-YY')`);
  }
  if (!Number.isInteger(input.currentSeq) || input.currentSeq < 0) {
    return err(`currentSeq must be non-negative integer; got ${input.currentSeq}`);
  }
  if (!Number.isInteger(input.padding) || input.padding < 1 || input.padding > 8) {
    return err(`padding must be integer in [1,8]; got ${input.padding}`);
  }
  const seq = input.currentSeq + 1;
  const padded = seq.toString().padStart(input.padding, '0');
  if (padded.length > input.padding) {
    return err(`sequence ${seq} exceeds padding ${input.padding}; reset FY or widen padding`);
  }
  const full = `${input.prefix}/${input.currentFy}/${padded}`;
  if (full.length > 16) {
    return err(`invoice number "${full}" exceeds CGST Rule 46(b) 16-char limit`);
  }
  return ok({ full, prefix: input.prefix, fy: input.currentFy, seq, padded });
}
