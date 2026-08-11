/**
 * Unit tests for the edge-safe TOTP "verified" cookie (Web Crypto HMAC).
 * These guard the 2FA gate: a forged / replayed / expired cookie must never
 * verify, and a correctly-signed one must.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { signTotpCookie, verifyTotpCookie } from '@/lib/totp-cookie';

const SECRET = 'test_auth_secret_at_least_32_chars_long_xx';
const USER = 'user-123';
const OTHER = 'user-999';

beforeAll(() => {
  process.env.AUTH_SECRET = SECRET;
});
afterAll(() => {
  process.env.AUTH_SECRET = undefined;
});

describe('signTotpCookie / verifyTotpCookie', () => {
  it('round-trips: a freshly signed cookie verifies for the same user', async () => {
    const now = 1_000_000;
    const cookie = await signTotpCookie(USER, now);
    expect(await verifyTotpCookie(cookie, USER, now)).toBe(true);
  });

  it('rejects a cookie for a different user (binding)', async () => {
    const now = 1_000_000;
    const cookie = await signTotpCookie(USER, now);
    expect(await verifyTotpCookie(cookie, OTHER, now)).toBe(false);
  });

  it('rejects once expired (24h TTL)', async () => {
    const signedAt = 1_000_000;
    const cookie = await signTotpCookie(USER, signedAt);
    const afterExpiry = signedAt + 24 * 60 * 60 * 1000 + 1;
    expect(await verifyTotpCookie(cookie, USER, afterExpiry)).toBe(false);
  });

  it('accepts just before expiry', async () => {
    const signedAt = 1_000_000;
    const cookie = await signTotpCookie(USER, signedAt);
    const justBefore = signedAt + 24 * 60 * 60 * 1000 - 1;
    expect(await verifyTotpCookie(cookie, USER, justBefore)).toBe(true);
  });

  it('rejects a tampered signature (forgery)', async () => {
    const now = 1_000_000;
    const cookie = await signTotpCookie(USER, now);
    const [uid, exp, sig] = cookie.split('.');
    if (!sig) throw new Error('Expected a signature in the signed cookie');
    // Flip the last hex nibble of the signature.
    const last = sig.slice(-1);
    const flipped = `${sig.slice(0, -1)}${last === '0' ? '1' : '0'}`;
    const forged = `${uid}.${exp}.${flipped}`;
    expect(await verifyTotpCookie(forged, USER, now)).toBe(false);
  });

  it('rejects a tampered expiry (extending the deadline invalidates the sig)', async () => {
    const now = 1_000_000;
    const cookie = await signTotpCookie(USER, now);
    const [uid, , sig] = cookie.split('.');
    const forged = `${uid}.${now + 999_999_999}.${sig}`;
    expect(await verifyTotpCookie(forged, USER, now)).toBe(false);
  });

  it('rejects a bare/forged value that never went through signing', async () => {
    expect(await verifyTotpCookie('1', USER)).toBe(false);
    expect(await verifyTotpCookie(`${USER}.9999999999999.deadbeef`, USER)).toBe(false);
  });

  it('rejects malformed and empty values', async () => {
    expect(await verifyTotpCookie(undefined, USER)).toBe(false);
    expect(await verifyTotpCookie(null, USER)).toBe(false);
    expect(await verifyTotpCookie('', USER)).toBe(false);
    expect(await verifyTotpCookie('a.b', USER)).toBe(false); // too few parts
    expect(await verifyTotpCookie('a.b.c.d', USER)).toBe(false); // too many parts
    expect(await verifyTotpCookie(`${USER}.notanumber.abcd`, USER)).toBe(false);
    expect(await verifyTotpCookie(`${USER}.1.xyz`, USER)).toBe(false); // non-hex sig
  });

  it('returns false (never throws) when no userId is supplied', async () => {
    const cookie = await signTotpCookie(USER, 1_000_000);
    expect(await verifyTotpCookie(cookie, '')).toBe(false);
  });

  it('signing throws when AUTH_SECRET is missing/short', async () => {
    process.env.AUTH_SECRET = 'too-short';
    await expect(signTotpCookie(USER)).rejects.toThrow(/AUTH_SECRET/);
    process.env.AUTH_SECRET = SECRET;
  });
});
