import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';

export type DocAction = 'accept' | 'pay';

/**
 * Generate a signed, time-limited token for a customer email action link.
 * Token is safe to embed in URLs (base64url encoded).
 */
export function generateDocActionToken(docId: string, action: DocAction, expiryDays = 30): string {
  const exp = Date.now() + expiryDays * 24 * 3600 * 1000;
  const payload = `${docId}|${action}|${exp}`;
  const sig = createHmac('sha256', env.AUTH_SECRET).update(payload).digest('base64url');
  return `${Buffer.from(payload).toString('base64url')}.${sig}`;
}

/**
 * Verify a token from a customer email action link.
 * Returns null if the token is invalid, tampered with, or expired.
 */
export function verifyDocActionToken(token: string): { docId: string; action: DocAction } | null {
  try {
    const dotIdx = token.lastIndexOf('.');
    if (dotIdx === -1) return null;

    const payloadB64 = token.slice(0, dotIdx);
    const sig = token.slice(dotIdx + 1);

    const payload = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const expectedSig = createHmac('sha256', env.AUTH_SECRET).update(payload).digest('base64url');

    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    const parts = payload.split('|');
    const [docId, action, expStr] = parts;
    if (!docId || !action || !expStr) return null;
    if (Date.now() > Number.parseInt(expStr, 10)) return null;
    if (action !== 'accept' && action !== 'pay') return null;

    return { docId, action: action as DocAction };
  } catch {
    return null;
  }
}
