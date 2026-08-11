import { createHash, randomInt } from 'node:crypto';
import { appOtpToken, appSalesDoc } from '@/db/schema';
import { db } from '@/lib/db';
import { sendRawEmail } from '@/lib/mailer';
import { checkEmailRateLimit } from '@/lib/rate-limit';
import { eq } from 'drizzle-orm';
import { type NextRequest, NextResponse } from 'next/server';

function isEmail(s: string) {
  return s.includes('@');
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    identifier?: string;
    docId?: string;
  } | null;
  const identifier = body?.identifier?.trim();
  const docId = body?.docId?.trim();

  if (!identifier || !docId) {
    return NextResponse.json(
      { ok: false, error: 'identifier and docId are required' },
      { status: 400 },
    );
  }

  if (!isEmail(identifier)) {
    return NextResponse.json(
      { ok: false, error: 'Please enter your email address to receive the OTP.' },
      { status: 400 },
    );
  }

  // Fetch the sales doc
  const [doc] = await db
    .select({
      customerSnapshot: appSalesDoc.customerSnapshot,
      status: appSalesDoc.status,
      total: appSalesDoc.total,
      docNumber: appSalesDoc.docNumber,
    })
    .from(appSalesDoc)
    .where(eq(appSalesDoc.id, docId))
    .limit(1);

  if (!doc) return NextResponse.json({ ok: false, error: 'Document not found' }, { status: 404 });
  if (['cancelled', 'rejected', 'expired'].includes(doc.status)) {
    return NextResponse.json(
      { ok: false, error: 'This document is no longer active' },
      { status: 400 },
    );
  }

  const snap = doc.customerSnapshot as {
    primaryContact?: { email?: string | null };
  } | null;
  const primaryEmail = snap?.primaryContact?.email ?? undefined;

  if (!primaryEmail || identifier.toLowerCase() !== primaryEmail.toLowerCase()) {
    return NextResponse.json(
      {
        ok: false,
        error: 'This email does not match our records for this invoice.',
      },
      { status: 400 },
    );
  }

  // Rate-limit: block if more than 3 OTPs requested in the last 5 minutes
  const allowed = await checkEmailRateLimit(identifier, 5 * 60 * 1000, 3);
  if (!allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Too many requests. Please wait a few minutes before requesting another code.',
      },
      { status: 429 },
    );
  }

  const otp = String(randomInt(100000, 1000000));
  const codeHash = createHash('sha256').update(otp).digest('hex');
  const expiresAt = new Date(Date.now() + 10 * 60_000);

  await db.insert(appOtpToken).values({
    email: identifier,
    purpose: 'customer_payment',
    salesDocId: docId,
    codeHash,
    expiresAt,
  });

  const INR = (n: number) =>
    n.toLocaleString('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const docTotal = INR(Number(doc.total));

  await sendRawEmail({
    to: primaryEmail,
    subject: `Your OTP for payment — ${doc.docNumber}`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
        <div style="font-weight:800;font-size:18px;margin-bottom:16px">
          <span style="color:#0f172a">RAPID</span><span style="color:#10B981">CIRCUITRY</span>
        </div>
        <p style="font-size:15px;color:#0f172a">Your one-time password to pay <strong>${doc.docNumber}</strong> (${docTotal}):</p>
        <div style="background:#f1f5f9;border-radius:8px;padding:20px;text-align:center;margin:20px 0">
          <span style="font-size:36px;font-weight:800;letter-spacing:0.15em;font-family:monospace;color:#0f172a">${otp}</span>
        </div>
        <p style="font-size:13px;color:#64748b">Valid for <strong>10 minutes</strong>. Do not share this with anyone.</p>
      </div>`,
  });

  return NextResponse.json({ ok: true, via: 'email' });
}
