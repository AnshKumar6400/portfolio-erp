import { appOtpToken } from '@/db/schema';
import { db } from '@/lib/db';
import { and, eq, gte, sql } from 'drizzle-orm';

/**
 * Email-based sliding window rate limit using the app_otp_token table.
 * Returns true if the request is allowed, false if the limit is exceeded.
 */
export async function checkEmailRateLimit(
  email: string,
  windowMs: number,
  maxRequests: number,
): Promise<boolean> {
  const since = new Date(Date.now() - windowMs);
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(appOtpToken)
    .where(and(eq(appOtpToken.email, email), gte(appOtpToken.createdAt, since)));

  return (row?.count ?? 0) < maxRequests;
}

// In-memory sliding window for magic-link sends (no DB table to query)
const magicLinkAttempts = new Map<string, number[]>();

export function checkMagicLinkRateLimit(
  email: string,
  windowMs = 5 * 60 * 1000,
  maxRequests = 3,
): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const attempts = (magicLinkAttempts.get(email) ?? []).filter((t) => t > cutoff);
  if (attempts.length >= maxRequests) {
    const retryAfterMs = (attempts[0] ?? now) + windowMs - now;
    return { allowed: false, retryAfterMs };
  }
  attempts.push(now);
  magicLinkAttempts.set(email, attempts);
  return { allowed: true, retryAfterMs: 0 };
}
