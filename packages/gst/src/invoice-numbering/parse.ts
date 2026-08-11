import { type Result, err, ok } from '../types/common';
import type { InvoiceNumber } from './next';

/**
 * Parse "RC/2026-27/0042" into structured parts.
 * Strict: rejects malformed prefixes, FYs, and seqs.
 */
export function parseInvoiceNumber(input: string): Result<InvoiceNumber, string> {
  const s = input.trim();
  const m = /^([A-Z][A-Z0-9]{0,5})\/(\d{4}-\d{2})\/(\d{1,8})$/.exec(s);
  if (!m) return err(`invoice number "${s}" does not match {PREFIX}/{FY}/{SEQ}`);
  const prefix = m[1] ?? '';
  const fy = m[2] ?? '';
  const padded = m[3] ?? '';
  const seq = Number.parseInt(padded, 10);
  if (!Number.isFinite(seq) || seq < 0) return err(`bad seq: ${padded}`);
  return ok({ full: s, prefix, fy, seq, padded });
}
