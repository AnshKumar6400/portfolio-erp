import { logger } from '@/lib/logger';
import { verifyRazorpayWebhookSignature } from '@/lib/razorpay';
import { settleRazorpayPayment } from '@/lib/razorpay-settlement';
import { _convertToTaxInvoiceInternal } from '@/server/actions/sales-docs';
import { getPaidAmount } from '@/server/queries/sales-docs';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const webhookSchema = z.object({
  event: z.string(),
  payload: z
    .object({
      payment: z.object({ entity: z.object({ id: z.string().min(1) }) }),
    })
    .optional(),
});

/**
 * Razorpay's durable settlement channel. Configure this endpoint for at least
 * payment.captured; all provider data is fetched again before we book it.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-razorpay-signature') ?? '';
  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    logger.warn('Razorpay webhook signature mismatch');
    return NextResponse.json({ ok: false, error: 'INVALID_SIGNATURE' }, { status: 401 });
  }

  let event: z.infer<typeof webhookSchema>;
  try {
    event = webhookSchema.parse(JSON.parse(rawBody));
  } catch (error) {
    logger.warn('Razorpay webhook payload invalid', { error });
    return NextResponse.json({ ok: false, error: 'INVALID_PAYLOAD' }, { status: 400 });
  }
  if (event.event !== 'payment.captured') {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const paymentId = event.payload?.payment.entity.id;
  if (!paymentId) {
    return NextResponse.json({ ok: false, error: 'INVALID_PAYLOAD' }, { status: 400 });
  }

  const result = await settleRazorpayPayment(paymentId);
  if (result.status === 'rejected') {
    // A valid but unbookable event should not be endlessly retried. It is logged
    // for investigation, while no ledger/document state is changed.
    logger.error('Razorpay captured payment rejected', { paymentId, reason: result.reason });
    return NextResponse.json({ ok: true, rejected: true });
  }
  if (result.status === 'settled') {
    try {
      const paid = await getPaidAmount(result.docId, result.orgId);
      if (paid >= result.total - 0.001) {
        await _convertToTaxInvoiceInternal(result.docId, result.orgId, null);
      }
    } catch (error) {
      logger.error('Razorpay payment settled but auto conversion failed', {
        paymentId,
        docId: result.docId,
        error,
      });
    }
  }
  return NextResponse.json({ ok: true, duplicate: result.status === 'duplicate' });
}

export const dynamic = 'force-dynamic';
