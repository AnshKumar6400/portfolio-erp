import { createHmac } from 'node:crypto';
import { verifyRazorpaySignature, verifyRazorpayWebhookSignature } from '@/lib/razorpay';
import { describe, expect, it } from 'vitest';

describe('Razorpay signatures', () => {
  it('accepts an authentic checkout signature and rejects a changed payment id', () => {
    const orderId = 'order_test_123';
    const paymentId = 'pay_test_123';
    const signature = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET ?? '')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(verifyRazorpaySignature(orderId, paymentId, signature)).toBe(true);
    expect(verifyRazorpaySignature(orderId, 'pay_test_other', signature)).toBe(false);
  });

  it('requires an authentic signature over the unmodified webhook body', () => {
    const rawBody = '{"event":"payment.captured"}';
    const signature = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET ?? '')
      .update(rawBody)
      .digest('hex');

    expect(verifyRazorpayWebhookSignature(rawBody, signature)).toBe(true);
    expect(verifyRazorpayWebhookSignature(`${rawBody} `, signature)).toBe(false);
    expect(verifyRazorpayWebhookSignature(rawBody, 'deadbeef')).toBe(false);
  });
});
