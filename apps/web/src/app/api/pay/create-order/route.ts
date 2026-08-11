import { appSalesDoc } from '@/db/schema';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { verifyPaySession } from '@/lib/pay-session';
import { getRazorpay } from '@/lib/razorpay';
import { getPaidAmount } from '@/server/queries/sales-docs';
import { eq } from 'drizzle-orm';
import { type NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const sessionCookie = req.cookies.get('pay_session')?.value;
  if (!sessionCookie) {
    return NextResponse.json(
      { ok: false, error: 'Session expired — please verify OTP again.' },
      { status: 401 },
    );
  }

  const body = (await req.json().catch(() => null)) as { docId?: string; amount?: number } | null;
  const docId = body?.docId?.trim();
  if (!docId) return NextResponse.json({ ok: false, error: 'docId required' }, { status: 400 });

  const session = verifyPaySession(sessionCookie);
  if (!session || session.docId !== docId) {
    return NextResponse.json({ ok: false, error: 'Invalid or expired session.' }, { status: 401 });
  }

  const [doc] = await db
    .select({
      orgId: appSalesDoc.orgId,
      total: appSalesDoc.total,
      docNumber: appSalesDoc.docNumber,
      status: appSalesDoc.status,
      type: appSalesDoc.type,
    })
    .from(appSalesDoc)
    .where(eq(appSalesDoc.id, docId))
    .limit(1);

  if (!doc) return NextResponse.json({ ok: false, error: 'Document not found.' }, { status: 404 });
  if (doc.type !== 'proforma' || !['sent', 'accepted', 'advance_received'].includes(doc.status)) {
    return NextResponse.json(
      { ok: false, error: 'Payment cannot be processed for this document.' },
      { status: 400 },
    );
  }

  const total = Number(doc.total);
  const paid = await getPaidAmount(docId, doc.orgId);
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100);

  if (balance <= 0) {
    return NextResponse.json(
      { ok: false, error: 'This document is already paid in full.' },
      { status: 400 },
    );
  }

  // Accept optional client amount; clamp to [0, balance] server-side — never trust the client
  const requestedAmount =
    typeof body?.amount === 'number' && Number.isFinite(body.amount) ? body.amount : balance;
  const clampedAmount = Math.min(Math.max(requestedAmount, 0), balance);

  if (clampedAmount <= 0) {
    return NextResponse.json(
      { ok: false, error: 'Amount must be greater than 0.' },
      { status: 400 },
    );
  }

  const amountPaise = Math.round(clampedAmount * 100);
  if (amountPaise < 100) {
    return NextResponse.json(
      { ok: false, error: 'Amount too small for online payment (minimum ₹1).' },
      { status: 400 },
    );
  }

  const rzp = getRazorpay();
  const order = await rzp.orders.create({
    amount: amountPaise,
    currency: 'INR',
    receipt: doc.docNumber,
    notes: { docId, docNumber: doc.docNumber },
  });

  return NextResponse.json({
    ok: true,
    orderId: order.id,
    amount: amountPaise,
    currency: 'INR',
    keyId: env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? env.RAZORPAY_KEY_ID,
    docNumber: doc.docNumber,
    total,
    paid,
    balance,
  });
}
