'use server';

import { users } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { TOTP_COOKIE_MAX_AGE_SEC, TOTP_COOKIE_NAME, signTotpCookie } from '@/lib/totp-cookie';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { authenticator } from 'otplib';

// Only mark the cookie Secure when actually served over HTTPS — same rule NextAuth's
// own cookies use in lib/auth.ts. A Secure cookie set over plain HTTP (e.g. this
// server on http://<ip>:3002) is silently dropped by the browser, so 2FA verification
// would succeed server-side but the client never persists the "verified" marker.
const APP_URL = env.AUTH_URL ?? env.NEXT_PUBLIC_APP_URL ?? '';
const USE_SECURE_COOKIES = APP_URL.startsWith('https://');

export async function verifyTotpAndClearPending(
  token: string,
): Promise<{ ok: true } | { error: string }> {
  const session = await auth();
  if (!session?.user?.id) return { error: 'Not authenticated.' };

  const [user] = await db
    .select({ totpSecret: users.totpSecret })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!user?.totpSecret) return { error: 'No 2FA secret found.' };

  const valid = authenticator.verify({ token, secret: user.totpSecret });
  if (!valid) return { error: 'Invalid code. Try again.' };

  // Set an HMAC-signed, server-side cookie that the middleware checks to let this
  // user past the 2FA gate. The JWT is stateless so we cannot clear totpPending
  // from it directly; the signed cookie is the verified marker (bound to the user
  // id + a 24h expiry, so it cannot be forged or replayed).
  const cookieValue = await signTotpCookie(session.user.id);

  const cookieStore = await cookies();
  cookieStore.set(TOTP_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: TOTP_COOKIE_MAX_AGE_SEC, // 24 hours
    secure: USE_SECURE_COOKIES,
  });

  return { ok: true };
}
