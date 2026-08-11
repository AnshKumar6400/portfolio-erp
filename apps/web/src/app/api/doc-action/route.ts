import { appAuditLog, appSalesDoc } from '@/db/schema';
import { db } from '@/lib/db';
import { verifyDocActionToken } from '@/lib/doc-action-token';
import { logger } from '@/lib/logger';
import { autoConvertAcceptedQuotation } from '@/server/actions/sales-docs';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';

const INR = (n: number) =>
  n.toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function htmlPage(heading: string, message: string, isError = false) {
  const icon = isError ? '⚠️' : '✅';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${heading} — Rapid Circuitry</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f1f5f9;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:16px}
    .card{background:#fff;border-radius:12px;padding:40px 36px;max-width:480px;width:100%;text-align:center;box-shadow:0 4px 24px rgba(0,0,0,.08)}
    .brand{font-size:18px;font-weight:800;letter-spacing:.04em;margin-bottom:28px}
    .brand .r{color:#0f172a}.brand .c{color:#10B981}
    .icon{font-size:52px;margin-bottom:16px}
    h1{color:#0f172a;font-size:22px;font-weight:700;margin-bottom:12px}
    p{color:#64748b;font-size:15px;line-height:1.6}
  </style>
</head>
<body>
  <div class="card">
    <div class="brand"><span class="r">RAPID</span><span class="c">CIRCUITRY</span></div>
    <div class="icon">${icon}</div>
    <h1>${heading}</h1>
    <p>${message}</p>
  </div>
</body>
</html>`;
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token');

  if (!token) {
    return new NextResponse(
      htmlPage(
        'Invalid Link',
        'This link is missing required information. Please contact Rapid Circuitry.',
        true,
      ),
      { status: 400, headers: { 'Content-Type': 'text/html' } },
    );
  }

  const verified = verifyDocActionToken(token);
  if (!verified) {
    return new NextResponse(
      htmlPage(
        'Link Expired',
        'This link has expired or is invalid. Please contact Rapid Circuitry at accounts@rapidcircuitry.com for assistance.',
        true,
      ),
      { status: 400, headers: { 'Content-Type': 'text/html' } },
    );
  }

  const { docId, action } = verified;

  const rows = await db
    .select({
      orgId: appSalesDoc.orgId,
      status: appSalesDoc.status,
      type: appSalesDoc.type,
      docNumber: appSalesDoc.docNumber,
      total: appSalesDoc.total,
    })
    .from(appSalesDoc)
    .where(eq(appSalesDoc.id, docId))
    .limit(1);

  const doc = rows[0];
  if (!doc) {
    return new NextResponse(
      htmlPage(
        'Not Found',
        'We could not find this document. Please contact Rapid Circuitry.',
        true,
      ),
      { status: 404, headers: { 'Content-Type': 'text/html' } },
    );
  }

  const terminalStates = ['rejected', 'expired', 'cancelled'];
  if (terminalStates.includes(doc.status)) {
    return new NextResponse(
      htmlPage(
        'Document Closed',
        `${doc.docNumber} has been ${doc.status} and cannot be updated. Please contact Rapid Circuitry.`,
        true,
      ),
      { status: 400, headers: { 'Content-Type': 'text/html' } },
    );
  }

  const orgId = doc.orgId;
  const totalStr = INR(Number(doc.total));

  // ── Accept quotation ──────────────────────────────────────────────────────
  if (action === 'accept') {
    if (['accepted', 'submitted', 'advance_received'].includes(doc.status)) {
      return new NextResponse(
        htmlPage(
          'Already Accepted',
          `Quotation ${doc.docNumber} has already been accepted. Rapid Circuitry has been notified and will be in touch.`,
        ),
        { status: 200, headers: { 'Content-Type': 'text/html' } },
      );
    }

    await db
      .update(appSalesDoc)
      .set({ status: 'accepted', updatedAt: new Date() })
      .where(and(eq(appSalesDoc.id, docId), eq(appSalesDoc.orgId, orgId)));

    await db
      .insert(appAuditLog)
      .values({
        orgId,
        userId: null,
        action: 'sales_doc.customer_accepted',
        entityType: 'sales_doc',
        entityId: docId,
        metadata: { docNumber: doc.docNumber, via: 'email_link' },
      })
      .catch(() => undefined);

    revalidatePath('/sales');
    revalidatePath(`/sales/quotations/${docId}`);

    // Best-effort auto-convert: accepted quotation → proforma (sent)
    void autoConvertAcceptedQuotation(docId, orgId).catch((err) =>
      logger.error('doc-action accept: autoConvertAcceptedQuotation failed', {
        docId,
        error: err,
      }),
    );

    return new NextResponse(
      htmlPage(
        'Quotation Accepted!',
        `Thank you! Quotation ${doc.docNumber} for ${totalStr} has been accepted. The Rapid Circuitry team has been notified and will be in touch shortly.`,
      ),
      { status: 200, headers: { 'Content-Type': 'text/html' } },
    );
  }

  return new NextResponse(
    htmlPage('Error', 'Unknown action. Please contact Rapid Circuitry.', true),
    { status: 400, headers: { 'Content-Type': 'text/html' } },
  );
}
