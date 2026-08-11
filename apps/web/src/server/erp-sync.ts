import 'server-only';
import { appAuditLog, appErpSyncQueue } from '@/db/schema';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';

/**
 * ERP sync queue helper — Sprint 01 stub.
 *
 * Persists intent to `app_erp_sync_queue` (status = "pending") and mirrors to
 * `app_audit_log`. A background worker (SPRINT_03+) picks up pending rows and
 * pushes to Frappe REST API.
 */
export type ErpEntityKind = 'customer' | 'supplier' | 'item' | 'organization' | 'contact';

export async function enqueueErpSync(args: {
  entityKind: ErpEntityKind;
  entityId: string;
  payload: Record<string, unknown>;
  actorUserId?: string | null;
}): Promise<{ queueId: string }> {
  const [row] = await db
    .insert(appErpSyncQueue)
    .values({
      entityKind: args.entityKind,
      entityId: args.entityId,
      payload: args.payload,
    })
    .returning({ id: appErpSyncQueue.id });

  const queueId = row?.id ?? '';

  try {
    await db.insert(appAuditLog).values({
      userId: args.actorUserId ?? null,
      action: `erp.sync.enqueued.${args.entityKind}`,
      entityType: args.entityKind,
      entityId: args.entityId,
      metadata: { queueId, payload: args.payload },
    });
  } catch (err) {
    // Audit log write is best-effort — sync queue row already committed.
    logger.error('enqueueErpSync: audit log write failed', { error: err, queueId });
  }

  return { queueId };
}
