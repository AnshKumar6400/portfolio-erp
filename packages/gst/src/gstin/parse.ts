import type { Result } from '../types/common';
import { type GstinParts, validateGstin } from './validate';

/** Parse a GSTIN to its structured parts. Result variant — never throws. */
export function parseGstin(input: string): Result<GstinParts, string> {
  const r = validateGstin(input);
  if (r.valid) return { ok: true, value: r.parts };
  return { ok: false, error: r.message };
}

/** Extract just the state code from a GSTIN, or null on invalid. */
export function getStateCode(input: string): string | null {
  const r = validateGstin(input);
  return r.valid ? r.parts.stateCode : null;
}

/** Extract just the PAN from a GSTIN, or null on invalid. */
export function getPan(input: string): string | null {
  const r = validateGstin(input);
  return r.valid ? r.parts.pan : null;
}
