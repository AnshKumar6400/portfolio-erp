import { createHash } from 'node:crypto';
import { appOtpToken } from '@/db/schema';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { signPaySession } from '@/lib/pay-session';
import { and, eq, gt, isNull, lt } from 'drizzle-orm';
import { type NextRequest, NextResponse } from 'next/server';

// Only mark the cookie Secure when actually served over HTTPS (see lib/auth.ts).
// A Secure cookie set over plain HTTP is silently dropped by the browser.
const APP_URL = env.AUTH_URL ?? env.NEXT_PUBLIC_APP_URL ?? '';
const USE_SECURE_COOKIES = APP_URL.startsWith('https://');

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    identifier?: string;
    otp?: string;
    docId?: string;
  } | null;
  const identifier = body?.identifier?.trim();
  const otp = body?.otp?.trim();
  const docId = body?.docId?.trim();

  if (!identifier || !otp || !docId) {
    return NextResponse.json(
      { ok: false, error: 'identifier, otp, and docId are required' },
      { status: 400 },
    );
  }

  const [record] = await db
    .select()
    .from(appOtpToken)
    .where(
      and(
        eq(appOtpToken.email, identifier),
        eq(appOtpToken.purpose, 'customer_payment'),
        eq(appOtpToken.salesDocId, docId),
        isNull(appOtpToken.consumedAt),
        gt(appOtpToken.expiresAt, new Date()),
        lt(appOtpToken.attempts, 3),
      ),
    )
    .orderBy(appOtpToken.createdAt)
    .limit(1);

  if (!record) {
    return NextResponse.json(
      {
        ok: false,
        error: 'OTP has expired or does not exist. Please request a new one.',
      },
      { status: 400 },
    );
  }

  // Increment attempt count first (before checking) to prevent timing attacks
  await db
    .update(appOtpToken)
    .set({ attempts: record.attempts + 1 })
    .where(eq(appOtpToken.id, record.id));

  const entered = createHash('sha256').update(otp).digest('hex');
  if (entered !== record.codeHash) {
    const left = 2 - record.attempts;
    return NextResponse.json(
      {
        ok: false,
        error:
          left > 0
            ? `Incorrect OTP — ${left} attempt${left === 1 ? '' : 's'} remaining.`
            : 'Too many incorrect attempts. Please request a new OTP.',
      },
      { status: 400 },
    );
  }

  // Consume only if it is still valid and unused. This conditional update makes
  // concurrent replays fail instead of issuing multiple payment sessions.
  const [consumed] = await db
    .update(appOtpToken)
    .set({ consumedAt: new Date() })
    .where(
      and(
        eq(appOtpToken.id, record.id),
        eq(appOtpToken.purpose, 'customer_payment'),
        eq(appOtpToken.salesDocId, docId),
        eq(appOtpToken.codeHash, entered),
        isNull(appOtpToken.consumedAt),
        gt(appOtpToken.expiresAt, new Date()),
      ),
    )
    .returning({ id: appOtpToken.id });

  if (!consumed) {
    return NextResponse.json(
      { ok: false, error: 'OTP was already used or has expired. Please request a new one.' },
      { status: 400 },
    );
  }

  const sessionToken = signPaySession({
    identifier,
    docId,
    exp: Date.now() + 2 * 3600 * 1000, // 2 hours
  });

  const res = NextResponse.json({ ok: true });
  res.cookies.set('pay_session', sessionToken, {
    httpOnly: true,
    secure: USE_SECURE_COOKIES,
    sameSite: 'lax',
    maxAge: 2 * 3600,
    path: '/',
  });
  return res;
}
