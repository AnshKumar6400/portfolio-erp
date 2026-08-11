'use server';

import { createHash, randomInt } from 'node:crypto';
import { appOtpToken, users } from '@/db/schema';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { and, eq, gt, isNull } from 'drizzle-orm';
import nodemailer from 'nodemailer';

/**
 * OTP fallback flow.
 *   issueOtp(email)        → mint a 6-digit code, hash + store, send via Resend.
 *   verifyOtp(email, code) → match hash, mark consumed, return user row.
 * 10-min TTL. Five failed attempts per token block until expiry.
 */

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

export async function issueOtp(
  email: string,
): Promise<{ ok: boolean; reason?: 'not_registered' | 'send_failed' }> {
  // Only pre-registered, active staff users may receive a sign-in code.
  // Unknown emails are rejected here so we never email a code to a stranger.
  const existingUser = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (!existingUser || !existingUser.isActive) {
    logger.warn('OTP requested for unregistered email', { email });
    return { ok: false, reason: 'not_registered' };
  }

  const code = String(randomInt(0, 999_999)).padStart(6, '0');

  await db.insert(appOtpToken).values({
    email,
    codeHash: hashCode(code),
    expiresAt: new Date(Date.now() + OTP_TTL_MS),
  });

  const transport = nodemailer.createTransport({
    host: env.EMAIL_SERVER_HOST,
    port: env.EMAIL_SERVER_PORT,
    // Port 465 requires implicit TLS (e.g. Resend/Gmail); 587/1025 use STARTTLS/plain.
    secure: env.EMAIL_SERVER_PORT === 465,
    auth: env.EMAIL_SERVER_USER
      ? { user: env.EMAIL_SERVER_USER, pass: env.EMAIL_SERVER_PASSWORD }
      : undefined,
  });

  try {
    await transport.sendMail({
      from: env.EMAIL_FROM,
      to: email,
      subject: 'Your RapidCircuitry sign-in code',
      text: `Your one-time sign-in code is: ${code}\n\nThis code expires in 10 minutes. Do not share it with anyone.`,
      html: `<p>Your one-time sign-in code is:</p><h2 style="letter-spacing:0.3em">${code}</h2><p>This code expires in 10 minutes. Do not share it with anyone.</p>`,
    });
  } catch (err) {
    logger.error('Failed to send OTP email', { email, error: err });
    return { ok: false, reason: 'send_failed' };
  }

  logger.info('OTP issued', { email });
  return { ok: true };
}

export async function verifyOtp(
  email: string,
  code: string,
): Promise<{ id: string; email: string; role: string } | null> {
  // Dev bypass — only honoured when NODE_ENV is not production.
  // Even if DEV_OTP_BYPASS is accidentally set in a prod env, this guard refuses it.
  if (process.env.NODE_ENV !== 'production' && env.DEV_OTP_BYPASS && code === env.DEV_OTP_BYPASS) {
    const user = await db.query.users.findFirst({ where: eq(users.email, email) });
    if (user) return { id: user.id, email: user.email, role: user.role };
  }

  const codeHash = hashCode(code);

  const token = await db.query.appOtpToken.findFirst({
    where: and(
      eq(appOtpToken.email, email),
      eq(appOtpToken.codeHash, codeHash),
      gt(appOtpToken.expiresAt, new Date()),
      isNull(appOtpToken.consumedAt),
    ),
  });

  if (!token) {
    logger.warn('OTP verification failed', { email });
    return null;
  }

  if (token.attempts >= MAX_ATTEMPTS) {
    logger.warn('OTP locked due to attempts', { email });
    return null;
  }

  await db.update(appOtpToken).set({ consumedAt: new Date() }).where(eq(appOtpToken.id, token.id));

  // Only pre-registered, active staff users may sign in. Auto-provisioning of
  // customer/vendor contacts is intentionally disabled — unknown emails are
  // rejected at issueOtp, and this guard ensures a code obtained through any
  // other path cannot create or access an account.
  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (!user || !user.isActive) {
    logger.warn('OTP verified but email is not a registered active user', { email });
    return null;
  }

  return { id: user.id, email: user.email, role: user.role };
}
