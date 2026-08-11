import { appSalesDoc } from '@/db/schema';
import { isCronAuthorised } from '@/lib/cron-auth';
import { db } from '@/lib/db';
import { MAX_IRN_RETRIES, buildIrpPayload, nextRetryAt } from '@/lib/irn-service';
import { generateIrn } from '@/lib/irp-client';
// env is read inside irn-service (payload) and cron-auth (secret), not here.
import { logger } from '@/lib/logger';
import { and, eq, isNull, lte, or } from 'drizzle-orm';
import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Single-tenant by design: the NIC IRP seller identity comes from one global
// NIC_IRP_GSTIN, so this cron only processes that org's pending invoices.
const ORG_ID = '4f62ee3f-3726-4392-bb05-f2c40a4871b8';

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!isCronAuthorised(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = new Date();

  const pending = await db
    .select()
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, ORG_ID),
        eq(appSalesDoc.type, 'tax_invoice'),
        eq(appSalesDoc.irnPending, true),
        or(isNull(appSalesDoc.irnNextRetryAt), lte(appSalesDoc.irnNextRetryAt, now)),
      ),
    )
    .limit(20);

  if (pending.length === 0) {
    return NextResponse.json({ processed: 0, message: 'No pending IRN items' });
  }

  let succeeded = 0;
  let failed = 0;

  for (const doc of pending) {
    const retryCount = doc.irnRetryCount;

    if (retryCount >= MAX_IRN_RETRIES) {
      logger.error('IRN retry exhausted', { docId: doc.id, docNumber: doc.docNumber });
      await db
        .update(appSalesDoc)
        .set({ irnLastError: `Max retries (${MAX_IRN_RETRIES}) exhausted`, irnNextRetryAt: null })
        .where(eq(appSalesDoc.id, doc.id));
      failed++;
      continue;
    }

    try {
      const result = await generateIrn(buildIrpPayload(doc));

      if (result.ok) {
        await db
          .update(appSalesDoc)
          .set({
            irn: result.irn,
            ackNumber: result.ackNo,
            ackDate: new Date(result.ackDate),
            signedQrPayload: result.signedQrCode,
            irnPending: false,
            irnRetryCount: retryCount + 1,
            irnLastError: null,
            irnNextRetryAt: null,
            updatedAt: new Date(),
          })
          .where(eq(appSalesDoc.id, doc.id));

        logger.info('IRN obtained on retry', { docId: doc.id, irn: result.irn });
        succeeded++;
      } else {
        await db
          .update(appSalesDoc)
          .set({
            irnRetryCount: retryCount + 1,
            irnLastError: `${result.code}: ${result.message}`,
            irnNextRetryAt: nextRetryAt(retryCount + 1),
            updatedAt: new Date(),
          })
          .where(eq(appSalesDoc.id, doc.id));
        logger.warn('IRN retry failed', { docId: doc.id, code: result.code });
        failed++;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await db
        .update(appSalesDoc)
        .set({
          irnRetryCount: retryCount + 1,
          irnLastError: message,
          irnNextRetryAt: nextRetryAt(retryCount + 1),
          updatedAt: new Date(),
        })
        .where(eq(appSalesDoc.id, doc.id));
      logger.error('IRN retry threw', { docId: doc.id, error: message });
      failed++;
    }
  }

  return NextResponse.json({ processed: pending.length, succeeded, failed });
}
