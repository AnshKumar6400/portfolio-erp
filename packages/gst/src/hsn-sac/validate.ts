import { type Result, err, ok } from '../types/common';

/**
 * HSN must be 4, 6, or 8 digits; SAC must be 6 digits.
 *
 * `kind: 'auto'` infers from length: 6-digit starting with '99' is SAC,
 * everything else is HSN.
 */
export type CodeKind = 'HSN' | 'SAC' | 'auto';

export function validateCode(
  code: string,
  kind: CodeKind = 'auto',
): Result<{ kind: 'HSN' | 'SAC'; code: string }, string> {
  const s = code.trim();
  if (!/^\d+$/.test(s)) return err('code must be all digits');

  const looksLikeSac = s.length === 6 && s.startsWith('99');
  const resolved: 'HSN' | 'SAC' = kind === 'auto' ? (looksLikeSac ? 'SAC' : 'HSN') : kind;

  if (resolved === 'SAC') {
    if (s.length !== 6) return err(`SAC must be 6 digits, got ${s.length}`);
    return ok({ kind: 'SAC', code: s });
  }
  if (s.length !== 4 && s.length !== 6 && s.length !== 8) {
    return err(`HSN must be 4, 6, or 8 digits, got ${s.length}`);
  }
  return ok({ kind: 'HSN', code: s });
}

/** Render an 8-digit HSN at the disclosure level applicable to a given AATO bracket. */
export function disclosureForAato(eightDigit: string, aatoCrores: number): string {
  if (eightDigit.length !== 8) return eightDigit;
  if (aatoCrores >= 5) return eightDigit.slice(0, 6);
  return eightDigit.slice(0, 4);
}
