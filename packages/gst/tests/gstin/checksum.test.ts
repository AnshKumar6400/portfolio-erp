import { describe, expect, it } from 'vitest';
import {
  charToValue,
  computeChecksum,
  valueToChar,
  verifyChecksum,
} from '../../src/gstin/checksum.js';

describe('gstin/checksum', () => {
  it('charToValue maps 0..Z correctly', () => {
    expect(charToValue('0')).toBe(0);
    expect(charToValue('9')).toBe(9);
    expect(charToValue('A')).toBe(10);
    expect(charToValue('Z')).toBe(35);
    expect(charToValue('a')).toBe(10);
    expect(charToValue('!')).toBe(-1);
    expect(charToValue('AB')).toBe(-1);
  });

  it('valueToChar inverts charToValue', () => {
    for (let i = 0; i < 36; i++) {
      const c = valueToChar(i);
      expect(charToValue(c)).toBe(i);
    }
    expect(() => valueToChar(36)).toThrow();
    expect(() => valueToChar(-1)).toThrow();
  });

  it('computeChecksum produces R for 36AAJCC4328F1Z (real-world Caropet GSTIN)', () => {
    expect(computeChecksum('36AAJCC4328F1Z')).toBe('R');
  });

  it('computeChecksum rejects wrong-length input', () => {
    expect(() => computeChecksum('TOO_SHORT')).toThrow();
    expect(() => computeChecksum('TOO_LONG_INPUT_HERE')).toThrow();
  });

  it('verifyChecksum returns true for the canonical Caropet GSTIN', () => {
    expect(verifyChecksum('36AAJCC4328F1ZR')).toBe(true);
  });

  it('verifyChecksum returns false for tampered checksum', () => {
    expect(verifyChecksum('36AAJCC4328F1ZA')).toBe(false);
    expect(verifyChecksum('36AAJCC4328F1Z0')).toBe(false);
  });

  it('verifyChecksum returns false for wrong-length input', () => {
    expect(verifyChecksum('SHORT')).toBe(false);
    expect(verifyChecksum('TOOLONG_GSTIN_INPUT_HERE')).toBe(false);
  });

  it('computeChecksum is deterministic', () => {
    const a = computeChecksum('27ABCDE1234F1Z');
    const b = computeChecksum('27ABCDE1234F1Z');
    expect(a).toBe(b);
  });
});
