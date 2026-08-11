import { isValidStateCode } from '../state/lookup';
import { verifyChecksum } from './checksum';

/**
 * GSTIN structure (15 chars):
 *   [0-1]  : 2-digit state code
 *   [2-11] : 10-char PAN (5 alpha + 4 digit + 1 alpha)
 *   [12]   : entity number (1-9 or A-Z) — distinguishes multiple registrations on same PAN
 *   [13]   : default 'Z' (unused alphabet placeholder)
 *   [14]   : checksum char
 *
 * Reference: CBIC GSTIN structure circular; india_compliance ERPNext app.
 */

export type GstinError =
  | 'EMPTY'
  | 'WRONG_LENGTH'
  | 'INVALID_FORMAT'
  | 'INVALID_STATE_CODE'
  | 'INVALID_PAN_SEGMENT'
  | 'INVALID_ENTITY_CHAR'
  | 'INVALID_DEFAULT_CHAR'
  | 'BAD_CHECKSUM';

export interface GstinParts {
  /** Full 15-char GSTIN, uppercased. */
  full: string;
  /** Positions 0-1: state code. */
  stateCode: string;
  /** Positions 2-11: PAN. */
  pan: string;
  /** Position 12: entity number (multiple registrations indicator). */
  entity: string;
  /** Position 13: default char (typically 'Z'). */
  default: string;
  /** Position 14: checksum char. */
  checksum: string;
}

export type GstinValidation =
  | { valid: true; parts: GstinParts }
  | { valid: false; error: GstinError; message: string };

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const ENTITY_REGEX = /^[A-Z0-9]$/;
const FORMAT_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9][A-Z0-9][A-Z0-9]$/;

/**
 * Validate a GSTIN. Returns a discriminated union — never throws on user input.
 *
 * Detects: empty, wrong length, format mismatch, invalid state code,
 * invalid PAN segment, invalid entity char, invalid default char, bad checksum.
 *
 * @example
 *   const r = validateGstin('36AAJCC4328F1ZR');
 *   if (r.valid) console.log(r.parts.stateCode); // "36"
 */
export function validateGstin(input: string): GstinValidation {
  if (input == null || input === '') {
    return { valid: false, error: 'EMPTY', message: 'GSTIN is empty' };
  }
  const s = input.trim().toUpperCase();
  if (s.length !== 15) {
    return {
      valid: false,
      error: 'WRONG_LENGTH',
      message: `GSTIN must be 15 characters; got ${s.length}`,
    };
  }
  if (!FORMAT_REGEX.test(s)) {
    return {
      valid: false,
      error: 'INVALID_FORMAT',
      message: 'GSTIN format must be 2 digits + 10-char PAN + 1 entity + 1 default + 1 checksum',
    };
  }

  const stateCode = s.slice(0, 2);
  const pan = s.slice(2, 12);
  const entity = s.charAt(12);
  const defaultChar = s.charAt(13);
  const checksum = s.charAt(14);

  if (!isValidStateCode(stateCode)) {
    return {
      valid: false,
      error: 'INVALID_STATE_CODE',
      message: `Unknown state code: ${stateCode}`,
    };
  }
  if (!PAN_REGEX.test(pan)) {
    return {
      valid: false,
      error: 'INVALID_PAN_SEGMENT',
      message: `PAN segment invalid: ${pan} (expected 5 alpha + 4 digit + 1 alpha)`,
    };
  }
  if (!ENTITY_REGEX.test(entity)) {
    return {
      valid: false,
      error: 'INVALID_ENTITY_CHAR',
      message: `Entity char invalid: ${entity}`,
    };
  }
  if (!/^[A-Z0-9]$/.test(defaultChar)) {
    return {
      valid: false,
      error: 'INVALID_DEFAULT_CHAR',
      message: `Default char invalid: ${defaultChar}`,
    };
  }
  if (!verifyChecksum(s)) {
    return {
      valid: false,
      error: 'BAD_CHECKSUM',
      message: `Checksum mismatch: got ${checksum}`,
    };
  }

  return {
    valid: true,
    parts: {
      full: s,
      stateCode,
      pan,
      entity,
      default: defaultChar,
      checksum,
    },
  };
}

/** Quick boolean — true iff fully valid. */
export function isValidGstin(input: string): boolean {
  return validateGstin(input).valid;
}
