/**
 * GSTIN checksum algorithm (15-character format).
 *
 * Algorithm (per CBIC documentation):
 *   1. Build a base-36 alphabet: '0'-'9' = 0-9, 'A'-'Z' = 10-35.
 *   2. For each of the first 14 characters, take its base-36 value.
 *   3. Multiply alternately by 1 and 2 starting with weight 1 at position 0.
 *      (positions 0,2,4,... -> *1; positions 1,3,5,... -> *2)
 *   4. For each weighted product, sum quotient + remainder when divided by 36.
 *   5. Sum all those values, then compute (36 - sum % 36) % 36.
 *   6. Map that number back to the alphabet — that is the 15th character.
 *
 * This is functionally a Luhn-mod-36 variant.
 */

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const BASE = 36;

/** Map a single character to its base-36 numeric value. Returns -1 if invalid. */
export function charToValue(c: string): number {
  if (c.length !== 1) return -1;
  const idx = ALPHABET.indexOf(c.toUpperCase());
  return idx;
}

/** Map a base-36 numeric value to its character. */
export function valueToChar(v: number): string {
  if (v < 0 || v >= BASE) {
    throw new RangeError(`valueToChar: out of range: ${v}`);
  }
  return ALPHABET.charAt(v);
}

/**
 * Compute the GSTIN checksum character from the first 14 characters.
 * Returns the expected 15th character.
 */
export function computeChecksum(first14: string): string {
  if (first14.length !== 14) {
    throw new RangeError(`computeChecksum: expected 14 chars, got ${first14.length}`);
  }
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const ch = first14.charAt(i);
    const v = charToValue(ch);
    if (v < 0) {
      throw new RangeError(`computeChecksum: invalid char at ${i}: ${ch}`);
    }
    const weight = (i % 2) + 1;
    const product = v * weight;
    const digit = ((product / BASE) | 0) + (product % BASE);
    sum += digit;
  }
  const checksumValue = (BASE - (sum % BASE)) % BASE;
  return valueToChar(checksumValue);
}

/** Verify the 15th character against the computed checksum. */
export function verifyChecksum(gstin: string): boolean {
  if (gstin.length !== 15) return false;
  try {
    const expected = computeChecksum(gstin.slice(0, 14));
    return expected === gstin.charAt(14).toUpperCase();
  } catch {
    return false;
  }
}
