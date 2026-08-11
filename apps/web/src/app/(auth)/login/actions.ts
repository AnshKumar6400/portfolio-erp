'use server';

import { signIn } from '@/lib/auth';
import { issueOtp } from '@/server/actions/auth-otp';
import { isRedirectError } from 'next/dist/client/components/redirect-error';

export async function sendCodeAction(email: string): Promise<{ ok: boolean; error?: string }> {
  if (!email?.trim() || !email.includes('@')) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  const result = await issueOtp(email.trim().toLowerCase());
  if (!result.ok) {
    if (result.reason === 'not_registered') {
      return { ok: false, error: 'User is not registered. Please contact your administrator.' };
    }
    return { ok: false, error: 'Failed to send code — check SMTP config.' };
  }
  return { ok: true };
}

export async function signInWithOtpAction(
  email: string,
  code: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    // redirect:false — establish the session + set the cookie, then let the
    // client do a hard navigation. Avoids fragile server-action redirects that
    // were causing 405s and post-login refresh loops.
    await signIn('otp', {
      email: email.trim().toLowerCase(),
      code: code.trim(),
      redirect: false,
    });
    return { ok: true };
  } catch (err) {
    if (isRedirectError(err)) throw err;
    return { ok: false, error: 'Incorrect or expired code. Please try again.' };
  }
}

export async function sendMagicLinkAction(email: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await signIn('nodemailer', {
      email: email.trim().toLowerCase(),
      redirectTo: '/dashboard',
    });
    return { ok: true };
  } catch (err) {
    if (isRedirectError(err)) throw err;
    return { ok: false, error: 'Failed to send magic link — check SMTP config.' };
  }
}
