import 'server-only';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

/**
 * SMS via Fast2SMS (https://fast2sms.com) — popular Indian provider with a free tier.
 *
 * To enable: set SMS_API_KEY in your environment.
 * Get a free API key at https://fast2sms.com → register → API.
 *
 * Docs: https://docs.fast2sms.com
 */

export interface SmsResult {
  ok: boolean;
  error?: string;
}

/**
 * Send an SMS to an Indian mobile number.
 * @param to  Phone number — digits only or with +91 / 0 prefix (normalised internally)
 * @param message  Message text (max ~160 chars for a single SMS)
 */
export async function sendSms(to: string, message: string): Promise<SmsResult> {
  if (!env.SMS_API_KEY) {
    logger.debug('SMS skipped — SMS_API_KEY not configured');
    return { ok: true };
  }

  const mobile = normaliseMobile(to);
  if (!mobile) {
    logger.warn('SMS skipped — invalid/missing phone number', { to });
    return { ok: false, error: 'Invalid phone number' };
  }

  try {
    const params = new URLSearchParams({
      authorization: env.SMS_API_KEY,
      sender_id: env.SMS_SENDER_ID,
      message,
      language: 'english',
      route: 'q', // Quick Transactional route
      numbers: mobile,
    });

    const res = await fetch(`https://www.fast2sms.com/dev/bulkV2?${params.toString()}`, {
      method: 'GET',
      headers: { 'cache-control': 'no-cache' },
    });

    const json = (await res.json()) as { return?: boolean; message?: string[] | string };

    if (!res.ok || json.return === false) {
      // Fast2SMS returns `message` as an array on success but sometimes a plain
      // string on errors — normalise both shapes before formatting.
      const detail = Array.isArray(json.message)
        ? json.message.join(', ')
        : (json.message ?? `HTTP ${res.status}`);
      logger.warn('SMS send failed', { mobile, detail });
      return { ok: false, error: detail };
    }

    logger.info('SMS sent', { mobile, chars: message.length });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('SMS exception', { mobile, error: msg });
    return { ok: false, error: msg };
  }
}

/** Strip country code / leading zero and return 10-digit Indian mobile, or null. */
function normaliseMobile(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length === 12) return digits.slice(2);
  if (digits.length === 10) return digits;
  return null;
}
