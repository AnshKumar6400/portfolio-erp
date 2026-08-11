import { checkCronAuth } from '@/lib/cron-auth';
import { describe, expect, it } from 'vitest';

describe('checkCronAuth', () => {
  const SECRET = 's3cr3t';

  it('accepts a correct Bearer token', () => {
    expect(checkCronAuth(`Bearer ${SECRET}`, SECRET, true)).toBe(true);
  });

  it('rejects a wrong / missing Bearer token when a secret is set', () => {
    expect(checkCronAuth('Bearer nope', SECRET, true)).toBe(false);
    expect(checkCronAuth(null, SECRET, true)).toBe(false);
    expect(checkCronAuth(SECRET, SECRET, true)).toBe(false); // missing "Bearer "
  });

  it('FAILS CLOSED in production when no secret is configured', () => {
    expect(checkCronAuth(null, undefined, true)).toBe(false);
    expect(checkCronAuth('Bearer anything', undefined, true)).toBe(false);
    expect(checkCronAuth(null, '', true)).toBe(false);
  });

  it('stays open outside production when no secret is configured (dev convenience)', () => {
    expect(checkCronAuth(null, undefined, false)).toBe(true);
    expect(checkCronAuth('Bearer anything', undefined, false)).toBe(true);
  });

  it('still enforces the token outside production when a secret IS set', () => {
    expect(checkCronAuth('Bearer nope', SECRET, false)).toBe(false);
    expect(checkCronAuth(`Bearer ${SECRET}`, SECRET, false)).toBe(true);
  });
});
