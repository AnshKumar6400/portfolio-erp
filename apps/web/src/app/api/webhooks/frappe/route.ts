import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { NextResponse } from 'next/server';
import { z } from 'zod';

/**
 * Frappe webhook receiver.
 *
 * Frappe sends a JSON body with X-Frappe-Webhook-Signature header carrying an
 * HMAC-SHA256 of the raw body using FRAPPE_WEBHOOK_SECRET. We verify in
 * constant time before dispatching.
 */

const eventSchema = z.object({
  event: z.string(),
  doctype: z.string(),
  name: z.string(),
  data: z.unknown().optional(),
});

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-frappe-webhook-signature') ?? '';

  const expected = createHmac('sha256', env.FRAPPE_WEBHOOK_SECRET).update(rawBody).digest('hex');

  if (!signature || !safeEqual(signature, expected)) {
    logger.warn('Frappe webhook signature mismatch');
    return NextResponse.json({ ok: false, error: 'INVALID_SIGNATURE' }, { status: 401 });
  }

  let parsed: z.infer<typeof eventSchema>;
  try {
    parsed = eventSchema.parse(JSON.parse(rawBody));
  } catch (err) {
    logger.warn('Frappe webhook payload invalid', { error: err });
    return NextResponse.json({ ok: false, error: 'INVALID_PAYLOAD' }, { status: 400 });
  }

  // TODO: dispatch by event/doctype combination.
  logger.info('Frappe webhook received', {
    event: parsed.event,
    doctype: parsed.doctype,
    name: parsed.name,
  });

  return NextResponse.json({ ok: true });
}

export const dynamic = 'force-dynamic';
