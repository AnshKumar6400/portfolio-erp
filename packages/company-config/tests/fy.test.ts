import { describe, expect, it } from 'vitest';
import { currentFy, fyDateRange, fyOf, fyToString, isInFy } from '../src/fy.js';
import type { FyString } from '../src/types.js';

describe('fyOf', () => {
  it('1 Apr 2026 → "2026-27"', () => {
    expect(fyOf(new Date(2026, 3, 1))).toBe('2026-27');
  });

  it('31 Mar 2027 → "2026-27"', () => {
    expect(fyOf(new Date(2027, 2, 31))).toBe('2026-27');
  });

  it('1 Apr 2027 → "2027-28"', () => {
    expect(fyOf(new Date(2027, 3, 1))).toBe('2027-28');
  });

  it('31 Mar 2026 → "2025-26" (before April rollover)', () => {
    expect(fyOf(new Date(2026, 2, 31))).toBe('2025-26');
  });

  it('1 Jan 2027 → "2026-27" (mid-FY)', () => {
    expect(fyOf(new Date(2027, 0, 1))).toBe('2026-27');
  });

  it('produces a two-digit suffix', () => {
    const fy = fyOf(new Date(2099, 3, 1));
    const suffix = fy.split('-')[1];
    expect(suffix).toBeDefined();
    expect(suffix).toHaveLength(2);
  });
});

describe('currentFy', () => {
  it('returns a string matching YYYY-YY format', () => {
    expect(currentFy()).toMatch(/^\d{4}-\d{2}$/);
  });
});

describe('fyToString', () => {
  it('formats "2026-27" as "FY 2026–27"', () => {
    expect(fyToString('2026-27' as FyString)).toBe('FY 2026–27');
  });
});

describe('isInFy', () => {
  it('returns true for a date inside the given FY', () => {
    expect(isInFy(new Date(2026, 5, 15), '2026-27' as FyString)).toBe(true);
  });

  it('returns false for a date outside the given FY', () => {
    expect(isInFy(new Date(2025, 5, 15), '2026-27' as FyString)).toBe(false);
  });
});

describe('fyDateRange', () => {
  it('start is 1 April of the start year', () => {
    const { start } = fyDateRange('2026-27' as FyString);
    expect(start.getMonth()).toBe(3); // April = index 3
    expect(start.getDate()).toBe(1);
    expect(start.getFullYear()).toBe(2026);
  });

  it('end is 31 March of the end year', () => {
    const { end } = fyDateRange('2026-27' as FyString);
    expect(end.getMonth()).toBe(2); // March = index 2
    expect(end.getDate()).toBe(31);
    expect(end.getFullYear()).toBe(2027);
  });

  it('throws RangeError for an invalid FY string', () => {
    expect(() => fyDateRange('not-a-fy' as FyString)).toThrow(RangeError);
  });
});
