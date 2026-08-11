/**
 * Edge-safe signing/verification for the `totp_verified` marker cookie.
 *
 * A staff user with 2FA enabled carries `totpPending: true` in their session
 * JWT until they pass the second factor. On success we set an HMAC-signed
 * cookie that the middleware checks to let them through. Because Next.js
 * middleware runs on the edge runtime, this uses the Web Crypto API
 * (`crypto.subtle`) rather than `node:crypto`, so it works in BOTH the edge
 * middleware and Node server actions from a single implementation.
 *
 * Cookie value format:  `${userId}.${expiresAtMs}.${hmacHex}`
 *   hmac = HMAC-SHA256(AUTH_SECRET, `${userId}.${expiresAtMs}`)
 *
 * The signature binds the cookie to a specific user id and expiry, so it cannot
 * be forged (needs AUTH_SECRET) or replayed across users / after expiry.
 */

export const TOTP_COOKIE_NAME = 'totp_verified';
/** Verified state is valid for 24h. */
export const TOTP_COOKIE_TTL_MS = 24 * 60 * 60 * 1000;
export const TOTP_COOKIE_MAX_AGE_SEC = TOTP_COOKIE_TTL_MS / 1000;

function getSecret(): string | null {
  const s = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  return s && s.length >= 32 ? s : null;
}

function toHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let hex = '';
  for (const b of bytes) hex += b.toString(16).padStart(2, '0');
  return hex;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function importKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage],
  );
}

/**
 * Produce a signed cookie value for `userId`, valid for {@link TOTP_COOKIE_TTL_MS}.
 * @param now injectable clock for tests.
 * @throws if AUTH_SECRET is missing or shorter than 32 chars.
 */
export async function signTotpCookie(userId: string, now: number = Date.now()): Promise<string> {
  const secret = getSecret();
  if (!secret) throw new Error('AUTH_SECRET is not configured (min 32 chars)');
  const expiresAt = now + TOTP_COOKIE_TTL_MS;
  const payload = `${userId}.${expiresAt}`;
  const key = await importKey(secret, 'sign');
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return `${payload}.${toHex(sig)}`;
}

/**
 * Constant-time verification that `cookieValue` is a valid, unexpired signature
 * bound to `userId`. Returns false on any tampering, expiry, user mismatch,
 * malformed value, or missing/short secret. Never throws.
 * @param now injectable clock for tests.
 */
export async function verifyTotpCookie(
  cookieValue: string | undefined | null,
  userId: string,
  now: number = Date.now(),
): Promise<boolean> {
  if (!cookieValue || !userId) return false;
  const parts = cookieValue.split('.');
  if (parts.length !== 3) return false;
  const [embeddedUserId, expiresAtStr, sigHex] = parts as [string, string, string];
  if (embeddedUserId !== userId) return false;
  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || now > expiresAt) return false;
  const secret = getSecret();
  if (!secret) return false;
  const sigBytes = hexToBytes(sigHex);
  if (!sigBytes) return false;
  try {
    const key = await importKey(secret, 'verify');
    // crypto.subtle.verify performs a constant-time comparison internally.
    return await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(`${embeddedUserId}.${expiresAtStr}`),
    );
  } catch {
    return false;
  }
}
