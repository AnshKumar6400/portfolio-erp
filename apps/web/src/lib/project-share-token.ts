import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';

/**
 * Signed, time-limited token for a public (no-login) project progress link.
 * Same HMAC scheme as the customer doc-action links: the client can open the
 * dashboard straight from the milestone email without authenticating.
 */
export function generateProjectShareToken(
  projectId: string,
  orgId: string,
  expiryDays = 90,
): string {
  const exp = Date.now() + expiryDays * 24 * 3600 * 1000;
  const payload = `${projectId}|${orgId}|${exp}`;
  const sig = createHmac('sha256', env.AUTH_SECRET).update(payload).digest('base64url');
  return `${Buffer.from(payload).toString('base64url')}.${sig}`;
}

export function verifyProjectShareToken(
  token: string,
): { projectId: string; orgId: string } | null {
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

    const [projectId, orgId, expStr] = payload.split('|');
    if (!projectId || !orgId || !expStr) return null;
    if (Date.now() > Number.parseInt(expStr, 10)) return null;

    return { projectId, orgId };
  } catch {
    return null;
  }
}
