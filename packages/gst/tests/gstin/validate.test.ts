import { describe, expect, it } from 'vitest';
import { generateMockGstin } from '../../src/gstin/mock.js';
import { isValidGstin, validateGstin } from '../../src/gstin/validate.js';

describe('gstin/validate', () => {
  describe('valid GSTINs', () => {
    it('accepts the canonical Caropet GSTIN 36AAJCC4328F1ZR', () => {
      const r = validateGstin('36AAJCC4328F1ZR');
      expect(r.valid).toBe(true);
      if (r.valid) {
        expect(r.parts.stateCode).toBe('36');
        expect(r.parts.pan).toBe('AAJCC4328F');
        expect(r.parts.entity).toBe('1');
        expect(r.parts.default).toBe('Z');
        expect(r.parts.checksum).toBe('R');
      }
    });

    it('handles lowercase + whitespace', () => {
      expect(validateGstin('  36aajcc4328f1zr  ').valid).toBe(true);
    });

    it('accepts mock GSTINs for various states', () => {
      const states = ['01', '07', '24', '27', '29', '33', '36', '37'];
      for (const state of states) {
        const m = generateMockGstin(state);
        const r = validateGstin(m);
        expect(r.valid, `state ${state} mock ${m}`).toBe(true);
      }
    });

    it('accepts a mock with entity char A-Z', () => {
      expect(validateGstin(generateMockGstin('27', 'AABCD1234E', 'A')).valid).toBe(true);
    });

    it('isValidGstin returns true for valid', () => {
      expect(isValidGstin('36AAJCC4328F1ZR')).toBe(true);
    });
  });

  describe('invalid GSTINs', () => {
    it('rejects empty string', () => {
      const r = validateGstin('');
      expect(r.valid).toBe(false);
      if (!r.valid) expect(r.error).toBe('EMPTY');
    });

    it('rejects wrong length', () => {
      for (const bad of ['1234', 'TOOSHORT', 'WAY_TOO_LONG_FOR_A_GSTIN_BY_FAR']) {
        const r = validateGstin(bad);
        expect(r.valid).toBe(false);
        if (!r.valid) expect(r.error).toBe('WRONG_LENGTH');
      }
    });

    it('rejects invalid format (special chars)', () => {
      const r = validateGstin('36AAJCC4328F1Z!');
      expect(r.valid).toBe(false);
      if (!r.valid) expect(r.error).toBe('INVALID_FORMAT');
    });

    it('rejects invalid state code (99)', () => {
      const r = validateGstin('99AAJCC4328F1ZA');
      expect(r.valid).toBe(false);
    });

    it('rejects invalid state code (00)', () => {
      const r = validateGstin('00AAJCC4328F1ZR');
      expect(r.valid).toBe(false);
    });

    it('rejects invalid PAN segment (digits in alpha block)', () => {
      const r = validateGstin('3611111A4328F1ZR');
      expect(r.valid).toBe(false);
    });

    it('rejects bad checksum', () => {
      const r = validateGstin('36AAJCC4328F1ZA');
      expect(r.valid).toBe(false);
      if (!r.valid) expect(r.error).toBe('BAD_CHECKSUM');
    });

    it('rejects bad checksum (digit)', () => {
      const r = validateGstin('36AAJCC4328F1Z0');
      expect(r.valid).toBe(false);
      if (!r.valid) expect(r.error).toBe('BAD_CHECKSUM');
    });

    it('isValidGstin returns false for invalid', () => {
      expect(isValidGstin('NOT_A_GSTIN')).toBe(false);
      expect(isValidGstin('')).toBe(false);
    });

    it('rejects PAN with digit in last position', () => {
      const r = validateGstin('36AAJCC43281F1ZR');
      expect(r.valid).toBe(false);
    });

    it('rejects null safely (runtime guard)', () => {
      // @ts-expect-error testing runtime guard
      const r = validateGstin(null);
      expect(r.valid).toBe(false);
    });
  });
});
