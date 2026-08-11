import 'server-only';
import { appAuditLog, appCustomerPayment, appSalesDoc } from '@/db/schema';
import { db } from '@/lib/db';
import { getRazorpay } from '@/lib/razorpay';
import { and, eq, sql } from 'drizzle-orm';

type SettlementResult =
  | { status: 'settled'; docId: string; orgId: string; total: number }
  | { status: 'duplicate'; docId: string }
  | { status: 'rejected'; reason: string };

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { code?: unknown; cause?: { code?: unknown }; message?: unknown };
  return (
    candidate.code === '23505' ||
    candidate.cause?.code === '23505' ||
    (typeof candidate.message === 'string' &&
      (candidate.message.includes('app_customer_payment_razorpay_payment_id_unique') ||
        candidate.message.includes('app_customer_payment_razorpay_order_id_unique')))
  );
}

/**
 * Settle a captured Razorpay payment from either Checkout confirmation or a
 * signed webhook. Provider records, rather than request fields, define the
 * document, amount, currency and payment method.
 */
export async function settleRazorpayPayment(
  paymentId: string,
  expectedDocId?: string,
): Promise<SettlementResult> {
  const [alreadyRecorded] = await db
    .select({ salesDocId: appCustomerPayment.salesDocId })
    .from(appCustomerPayment)
    .where(eq(appCustomerPayment.razorpayPaymentId, paymentId))
    .limit(1);
  if (alreadyRecorded?.salesDocId)
    return { status: 'duplicate', docId: alreadyRecorded.salesDocId };

  const rzp = getRazorpay();
  const payment = await rzp.payments.fetch(paymentId);
  if (!payment.order_id || payment.status !== 'captured' || payment.currency !== 'INR') {
    return { status: 'rejected', reason: 'Payment is not a captured INR order payment.' };
  }

  const order = await rzp.orders.fetch(payment.order_id);
  const notes = (order.notes ?? {}) as Record<string, string | undefined>;
  const docId = notes.docId;
  const amountPaise = Number(order.amount);
  if (
    !docId ||
    (expectedDocId && docId !== expectedDocId) ||
    !Number.isSafeInteger(amountPaise) ||
    amountPaise < 100 ||
    order.currency !== 'INR' ||
    order.status !== 'paid' ||
    payment.order_id !== order.id ||
    Number(payment.amount) !== amountPaise
  ) {
    return { status: 'rejected', reason: 'Provider payment does not match its expected order.' };
  }

  const actualAmount = amountPaise / 100;
  try {
    return await db.transaction(async (tx) => {
      // The document lock serializes independently-created orders for the same
      // proforma, preventing their combined amounts exceeding its balance.
      const locked = await tx.execute(sql`
        SELECT id, org_id, organization_id, status, type, total, doc_number
        FROM app_sales_doc
        WHERE id = ${docId}
        FOR UPDATE
      `);
      const document = locked.rows[0] as
        | {
            org_id: string;
            organization_id: string;
            status: string;
            type: string;
            total: string | number;
            doc_number: string;
          }
        | undefined;
      if (!document) return { status: 'rejected', reason: 'Sales document was not found.' };
      if (
        document.type !== 'proforma' ||
        !['sent', 'accepted', 'advance_received'].includes(document.status) ||
        order.receipt !== document.doc_number
      ) {
        return { status: 'rejected', reason: 'Sales document is not eligible for payment.' };
      }

      const [paymentTotal] = await tx
        .select({ total: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)` })
        .from(appCustomerPayment)
        .where(
          and(
            eq(appCustomerPayment.salesDocId, docId),
            eq(appCustomerPayment.orgId, document.org_id),
          ),
        );
      if (Number(paymentTotal?.total ?? 0) + actualAmount > Number(document.total) + 0.001) {
        return { status: 'rejected', reason: 'Payment exceeds the remaining document balance.' };
      }

      await tx.insert(appCustomerPayment).values({
        orgId: document.org_id,
        paymentDate: new Date(),
        organizationId: document.organization_id,
        salesDocId: docId,
        razorpayPaymentId: paymentId,
        razorpayOrderId: order.id,
        amount: actualAmount.toFixed(2),
        currency: 'INR',
        paymentMethod: payment.method ?? 'razorpay',
      });
      await tx
        .update(appSalesDoc)
        .set({ status: 'advance_received', updatedAt: new Date() })
        .where(and(eq(appSalesDoc.id, docId), eq(appSalesDoc.orgId, document.org_id)));
      await tx.insert(appAuditLog).values({
        orgId: document.org_id,
        userId: null,
        action: 'sales_doc.payment_received',
        entityType: 'sales_doc',
        entityId: docId,
        metadata: {
          razorpayPaymentId: paymentId,
          razorpayOrderId: order.id,
          amount: actualAmount.toFixed(2),
          via: expectedDocId ? 'razorpay_checkout' : 'razorpay_webhook',
        },
      });
      return {
        status: 'settled',
        docId,
        orgId: document.org_id,
        total: Number(document.total),
      };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { status: 'duplicate', docId };
    throw error;
  }
}
