'use server';

import { appAuditLog, appSalesDoc } from '@/db/schema';
import { auth } from '@/lib/auth';
import { getVerifiedCustomerPortalContact } from '@/lib/customer-portal';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { autoConvertAcceptedQuotation } from '@/server/actions/sales-docs';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

async function getVerifiedDoc(docId: string, organizationId: string, orgId: string) {
  const [doc] = await db
    .select({
      status: appSalesDoc.status,
      type: appSalesDoc.type,
      organizationId: appSalesDoc.organizationId,
    })
    .from(appSalesDoc)
    .where(and(eq(appSalesDoc.id, docId), eq(appSalesDoc.orgId, orgId)))
    .limit(1);
  if (!doc || doc.organizationId !== organizationId) return null;
  return doc;
}

export async function acceptQuotation(docId: string): Promise<void> {
  const session = await auth();
  if (!session?.user?.email || session.user.isActive === false || session.user.role !== 'client')
    return;

  const contact = await getVerifiedCustomerPortalContact(session.user);
  if (!contact) return;

  const doc = await getVerifiedDoc(docId, contact.organizationId, contact.orgId);
  if (!doc || doc.type !== 'quotation') return;
  if (['accepted', 'rejected', 'cancelled', 'expired'].includes(doc.status)) return;

  await db
    .update(appSalesDoc)
    .set({ status: 'accepted', updatedAt: new Date() })
    .where(and(eq(appSalesDoc.id, docId), eq(appSalesDoc.orgId, contact.orgId)));

  await db
    .insert(appAuditLog)
    .values({
      orgId: contact.orgId,
      userId: session.user.id,
      action: 'sales_doc.customer_accepted',
      entityType: 'sales_doc',
      entityId: docId,
      metadata: { via: 'customer_portal', customerEmail: session.user.email },
    })
    .catch(() => undefined);

  // Best-effort auto-convert: accepted quotation → proforma (sent)
  void autoConvertAcceptedQuotation(docId, contact.orgId).catch((err) =>
    logger.error('portal acceptQuotation: autoConvertAcceptedQuotation failed', {
      docId,
      error: err,
    }),
  );

  revalidatePath('/portal/customer');
}

export async function rejectQuotation(docId: string): Promise<void> {
  const session = await auth();
  if (!session?.user?.email || session.user.isActive === false || session.user.role !== 'client')
    return;

  const contact = await getVerifiedCustomerPortalContact(session.user);
  if (!contact) return;

  const doc = await getVerifiedDoc(docId, contact.organizationId, contact.orgId);
  if (!doc || doc.type !== 'quotation') return;
  if (!['draft', 'sent'].includes(doc.status)) return;

  await db
    .update(appSalesDoc)
    .set({ status: 'rejected', updatedAt: new Date() })
    .where(and(eq(appSalesDoc.id, docId), eq(appSalesDoc.orgId, contact.orgId)));

  await db
    .insert(appAuditLog)
    .values({
      orgId: contact.orgId,
      userId: session.user.id,
      action: 'sales_doc.customer_rejected',
      entityType: 'sales_doc',
      entityId: docId,
      metadata: { via: 'customer_portal', customerEmail: session.user.email },
    })
    .catch(() => undefined);

  revalidatePath('/portal/customer');
}
