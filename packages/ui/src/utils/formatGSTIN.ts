/**
 * GSTIN display and validation utilities.
 *
 * GSTIN format: 15 characters
 *   Positions 1-2  : State code (e.g., "36" = Telangana)
 *   Positions 3-12 : PAN (10 chars)
 *   Position 13    : Entity number (1-9, A-Z)
 *   Position 14    : Z (default)
 *   Position 15    : Check digit (alphanumeric)
 *
 * Company GSTIN: 36AAJCC4328F1ZR
 */

/** Regex for basic GSTIN format validation */
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Format GSTIN for human display with visual breaks.
 * "36AAJCC4328F1ZR" → "36 AAJCC4328F 1ZR"
 */
export function formatGSTIN(gstin: string): string {
  const clean = gstin.toUpperCase().replace(/\s/g, '');
  if (clean.length !== 15) return gstin;
  return `${clean.slice(0, 2)} ${clean.slice(2, 12)} ${clean.slice(12)}`;
}

/** Validate GSTIN format (does not call GSTN API — offline check only) */
export function isValidGSTIN(gstin: string): boolean {
  const clean = gstin.toUpperCase().replace(/\s/g, '');
  return GSTIN_REGEX.test(clean);
}

/** Extract state code from GSTIN (first 2 digits) */
export function gstinToStateCode(gstin: string): string {
  return gstin.slice(0, 2);
}

/** Extract PAN from GSTIN (positions 3-12) */
export function gstinToPAN(gstin: string): string {
  return gstin.slice(2, 12).toUpperCase();
}

/** Determine if transaction is inter-state (IGST applies) or intra-state (CGST+SGST applies) */
export function isInterState(fromGSTIN: string, toGSTIN: string): boolean {
  return gstinToStateCode(fromGSTIN) !== gstinToStateCode(toGSTIN);
}

/**
 * Validate check digit using the GSTIN Luhn-like algorithm.
 * Returns true if the 15th character is correct.
 */
export function isGSTINChecksumValid(gstin: string): boolean {
  const clean = gstin.toUpperCase().replace(/\s/g, '');
  if (clean.length !== 15) return false;

  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let sum = 0;

  for (let i = 0; i < 14; i++) {
    const val = chars.indexOf(clean[i] ?? '');
    if (val === -1) return false;
    const product = val * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }

  const checkVal = (36 - (sum % 36)) % 36;
  return chars[checkVal] === clean[14];
}
