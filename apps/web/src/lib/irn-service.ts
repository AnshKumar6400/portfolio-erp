import 'server-only';
import { appSalesDoc } from '@/db/schema';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { generateIrn } from '@/lib/irp-client';
import { logger } from '@/lib/logger';
import type { IrpGenerateRequest } from '@/server/schemas/irp';
import { eq } from 'drizzle-orm';

// Shared IRN (e-invoice) generation used by both the submit path and the
// /api/irn-retry cron, so the IRP payload and persistence stay in one place.

export const MAX_IRN_RETRIES = 4;
const BACKOFF_SECONDS = [0, 30, 120, 600, 3600];

/** Backoff schedule for the next retry attempt. */
export function nextRetryAt(retryCount: number): Date {
  const delaySecs = BACKOFF_SECONDS[Math.min(retryCount, BACKOFF_SECONDS.length - 1)] ?? 3600;
  return new Date(Date.now() + delaySecs * 1000);
}

type SalesDocRow = typeof appSalesDoc.$inferSelect;

/** Build the NIC IRP v1.1 request payload for a tax-invoice row. */
export function buildIrpPayload(doc: SalesDocRow): IrpGenerateRequest {
  const snapshot = (doc.customerSnapshot ?? {}) as Record<string, unknown>;
  return {
    Version: '1.1',
    TranDtls: { TaxSch: 'GST', SupTyp: 'B2B', RegRev: 'N' },
    DocDtls: {
      Typ: 'INV',
      No: doc.docNumber,
      Dt: new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(doc.docDate),
    },
    SellerDtls: {
      Gstin: env.NIC_IRP_GSTIN ?? '',
      LglNm: 'RAPID CIRCUITRY',
      Addr1: '8-2-293/82/A/803',
      Loc: 'Hyderabad',
      Pin: 500034,
      Stcd: '36',
    },
    BuyerDtls: {
      Gstin: (snapshot.gstin as string | undefined) || 'URP',
      LglNm: (snapshot.legalName as string | undefined) ?? 'Unknown',
      Pos: doc.placeOfSupplyStateCode,
      Addr1: 'N/A',
      Loc: 'N/A',
      Pin: 500001,
      Stcd: doc.placeOfSupplyStateCode,
    },
    ItemList: [],
    ValDtls: {
      Discount: 0,
      AssVal: Number(doc.subtotal),
      CgstVal: Number(doc.cgst),
      SgstVal: Number(doc.sgst),
      IgstVal: Number(doc.igst),
      CesVal: 0,
      OthChrg: 0,
      RndOffAmt: 0,
      TotInvVal: Number(doc.total),
    },
  };
}

/**
 * Best-effort IRN generation for a just-submitted tax invoice. Never throws.
 *
 * On success the IRN/ack/QR are stored and irnPending is cleared. On failure the
 * row is left irnPending=true with a backoff so the /api/irn-retry cron retries.
 * Callers should mark the doc irnPending=true first so it stays queued even if
 * the serverless invocation is torn down before this resolves.
 */
export async function tryGenerateIrn(docId: string): Promise<void> {
  try {
    const [doc] = await db.select().from(appSalesDoc).where(eq(appSalesDoc.id, docId)).limit(1);
    if (!doc || doc.type !== 'tax_invoice' || doc.irn) return;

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
          irnRetryCount: doc.irnRetryCount + 1,
          irnLastError: null,
          irnNextRetryAt: null,
          updatedAt: new Date(),
        })
        .where(eq(appSalesDoc.id, docId));
      logger.info('IRN obtained on submit', { docId, irn: result.irn });
    } else {
      await db
        .update(appSalesDoc)
        .set({
          irnPending: true,
          irnRetryCount: doc.irnRetryCount + 1,
          irnLastError: `${result.code}: ${result.message}`,
          irnNextRetryAt: nextRetryAt(doc.irnRetryCount + 1),
          updatedAt: new Date(),
        })
        .where(eq(appSalesDoc.id, docId));
      logger.warn('IRN generation failed on submit; queued for retry', {
        docId,
        code: result.code,
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Leave it queued for the cron; swallow so the submit response still succeeds.
    await db
      .update(appSalesDoc)
      .set({ irnPending: true, irnLastError: message, updatedAt: new Date() })
      .where(eq(appSalesDoc.id, docId))
      .catch(() => undefined);
    logger.error('tryGenerateIrn threw; queued for retry', { docId, error: message });
  }
}
