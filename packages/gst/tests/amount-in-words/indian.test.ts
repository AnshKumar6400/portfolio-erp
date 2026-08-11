import { describe, expect, it } from 'vitest';
import {
  amountInWordsFromPaise,
  amountInWordsFromRupees,
  rupeesBigintToWords,
} from '../../src/amount-in-words/indian.js';

describe('amount-in-words/indian', () => {
  describe('rupeesBigintToWords', () => {
    const cases: ReadonlyArray<readonly [bigint, string]> = [
      [0n, 'Zero'],
      [1n, 'One'],
      [10n, 'Ten'],
      [21n, 'Twenty-One'],
      [100n, 'One Hundred'],
      [101n, 'One Hundred One'],
      [999n, 'Nine Hundred Ninety-Nine'],
      [1000n, 'One Thousand'],
      [1234n, 'One Thousand Two Hundred Thirty-Four'],
      [100000n, 'One Lakh'],
      [325000n, 'Three Lakh Twenty-Five Thousand'],
      [1234567n, 'Twelve Lakh Thirty-Four Thousand Five Hundred Sixty-Seven'],
      [12345678n, 'One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight'],
      [123456789n, 'Twelve Crore Thirty-Four Lakh Fifty-Six Thousand Seven Hundred Eighty-Nine'],
      [
        999999999n,
        'Ninety-Nine Crore Ninety-Nine Lakh Ninety-Nine Thousand Nine Hundred Ninety-Nine',
      ],
    ];

    for (const [n, expected] of cases) {
      it(`${n} -> ${expected}`, () => {
        expect(rupeesBigintToWords(n)).toBe(expected);
      });
    }

    it('rejects negative', () => {
      expect(() => rupeesBigintToWords(-1n)).toThrow();
    });
  });

  describe('amountInWordsFromPaise', () => {
    it('pure rupee amount appends "Only"', () => {
      expect(amountInWordsFromPaise(100n)).toBe('Rupees One Only');
    });

    it('with paise component', () => {
      expect(amountInWordsFromPaise(32505050n)).toBe(
        'Rupees Three Lakh Twenty-Five Thousand Fifty and Fifty Paise Only',
      );
    });

    it('zero paise', () => {
      expect(amountInWordsFromPaise(0n)).toBe('Rupees Zero Only');
    });

    it('999999999.99 with paise', () => {
      expect(amountInWordsFromPaise(99999999999n)).toBe(
        'Rupees Ninety-Nine Crore Ninety-Nine Lakh Ninety-Nine Thousand Nine Hundred Ninety-Nine and Ninety-Nine Paise Only',
      );
    });

    it('negative is reflected as "Negative ..."', () => {
      expect(amountInWordsFromPaise(-150n)).toMatch(/^Negative Rupees One/);
    });
  });

  describe('amountInWordsFromRupees', () => {
    it('1234.56 -> proper words', () => {
      const r = amountInWordsFromRupees(1234.56);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.value).toBe(
          'Rupees One Thousand Two Hundred Thirty-Four and Fifty-Six Paise Only',
        );
      }
    });

    it('rejects NaN/Infinity', () => {
      expect(amountInWordsFromRupees(Number.NaN).ok).toBe(false);
      expect(amountInWordsFromRupees(Number.POSITIVE_INFINITY).ok).toBe(false);
    });
  });
});
