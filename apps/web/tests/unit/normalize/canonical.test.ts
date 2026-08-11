import {
  type MpnRef,
  mergeMpnRefs,
  mergeRowsByCanonical,
  preCleanDescription,
  slugifyCode,
  toNormalizedKey,
} from '@/lib/normalize/canonical';
import { describe, expect, it } from 'vitest';

describe('toNormalizedKey', () => {
  it('lowercases, trims, and collapses whitespace', () => {
    expect(toNormalizedKey('  Resistor   10K  ')).toBe('resistor 10k');
  });
  it('treats differently-cased same names as equal keys', () => {
    expect(toNormalizedKey('ESP32')).toBe(toNormalizedKey('esp32'));
  });
});

describe('preCleanDescription', () => {
  it('collapses whitespace and caps length at 200', () => {
    expect(preCleanDescription('RES  10k\n0805')).toBe('RES 10k 0805');
    expect(preCleanDescription('x'.repeat(300)).length).toBe(200);
  });
});

describe('slugifyCode', () => {
  it('uppercases and dash-joins alphanumerics', () => {
    expect(slugifyCode('Resistor 10k')).toBe('RESISTOR-10K');
  });
  it('falls back to ITEM for empty input', () => {
    expect(slugifyCode('!!!')).toBe('ITEM');
  });
});

describe('mergeMpnRefs', () => {
  const seenAt = '2026-06-04T00:00:00.000Z';
  it('appends a new mpn ref', () => {
    const out = mergeMpnRefs([], { mpn: 'ABC-1', manufacturer: 'Yageo' }, seenAt);
    expect(out).toEqual([{ mpn: 'ABC-1', manufacturer: 'Yageo', seenAt }]);
  });
  it('dedupes case-insensitively by mpn', () => {
    const existing: MpnRef[] = [{ mpn: 'ABC-1', manufacturer: 'Yageo', seenAt }];
    expect(mergeMpnRefs(existing, { mpn: 'abc-1', manufacturer: 'X' }, seenAt)).toEqual(existing);
  });
  it('ignores blank mpn', () => {
    expect(mergeMpnRefs([], { mpn: '', manufacturer: 'X' }, seenAt)).toEqual([]);
  });
});

describe('mergeRowsByCanonical', () => {
  it('sums qty for rows with the same canonical name (case-insensitive)', () => {
    const rows = [
      { canonicalName: 'Resistor 10k', qty: 2, mpn: 'A', manufacturer: 'Yageo' },
      { canonicalName: 'resistor 10k', qty: 1, mpn: 'B', manufacturer: 'Vishay' },
      { canonicalName: 'Resistor 30k', qty: 1 },
    ];
    const out = mergeRowsByCanonical(rows);
    expect(out).toHaveLength(2);
    const tenK = out.find((r) => r.key === 'resistor 10k');
    expect(tenK?.qty).toBe(3);
    expect(tenK?.refs).toEqual([
      { mpn: 'A', manufacturer: 'Yageo' },
      { mpn: 'B', manufacturer: 'Vishay' },
    ]);
    expect(tenK?.displayName).toBe('Resistor 10k');
  });
});
