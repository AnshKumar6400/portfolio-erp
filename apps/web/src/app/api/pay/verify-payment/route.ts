import { verifyPaySession } from '@/lib/pay-session';
import { verifyRazorpaySignature } from '@/lib/razorpay';
import { settleRazorpayPayment } from '@/lib/razorpay-settlement';
import { _convertToTaxInvoiceInternal } from '@/server/actions/sales-docs';
import { getPaidAmount } from '@/server/queries/sales-docs';
import { revalidatePath } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * Checkout's synchronous confirmation. The Razorpay signature proves the
 * browser response; settlement then re-fetches authoritative provider records.
 * The webhook independently calls the same settlement path for retries/events.
 */
export async function POST(req: NextRequest) {
  const sessionCookie = req.cookies.get('pay_session')?.value;
  if (!sessionCookie) {
    return NextResponse.json({ ok: false, error: 'Session expired.' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    docId?: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
  } | null;
  const { docId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = body ?? {};
  if (!docId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return NextResponse.json({ ok: false, error: 'Missing payment details.' }, { status: 400 });
  }

  const session = verifyPaySession(sessionCookie);
  if (!session || session.docId !== docId) {
    return NextResponse.json({ ok: false, error: 'Invalid session.' }, { status: 401 });
  }
  if (!verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
    return NextResponse.json(
      { ok: false, error: 'Payment signature verification failed.' },
      { status: 400 },
    );
  }

  const result = await settleRazorpayPayment(razorpayPaymentId, docId);
  if (result.status === 'rejected') {
    return NextResponse.json({ ok: false, error: result.reason }, { status: 400 });
  }

  revalidatePath('/sales');
  revalidatePath(`/sales/proformas/${docId}`);
  if (result.status === 'settled') {
    try {
      const paid = await getPaidAmount(result.docId, result.orgId);
      if (paid >= result.total - 0.001) {
        await _convertToTaxInvoiceInternal(result.docId, result.orgId, null);
      }
    } catch (error) {
      // The gateway payment remains settled even if optional document conversion fails.
      console.error('[verify-payment] auto invoice conversion failed', { docId, error });
    }
  }
  return NextResponse.json({ ok: true, duplicate: result.status === 'duplicate' });
}
