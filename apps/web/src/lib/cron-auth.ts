import 'server-only';

import { env } from '@/lib/env';

/**
 * Pure cron-auth check (unit-testable). Vercel Cron sends
 * `Authorization: Bearer <CRON_SECRET>` when the secret is configured.
 *
 * Fails CLOSED in production when no secret is set — a missing secret is a
 * misconfiguration and must never leave the endpoint open to anyone. Outside
 * production the endpoint stays open so local cron testing works without a
 * secret.
 */
export function checkCronAuth(
  authHeader: string | null,
  secret: string | undefined,
  isProd: boolean,
): boolean {
  if (!secret) return !isProd;
  return authHeader === `Bearer ${secret}`;
}

/** Verify a cron request against CRON_SECRET (see checkCronAuth). */
export function isCronAuthorised(req: { headers: { get(name: string): string | null } }): boolean {
  return checkCronAuth(
    req.headers.get('authorization'),
    env.CRON_SECRET,
    process.env.NODE_ENV === 'production',
  );
}
