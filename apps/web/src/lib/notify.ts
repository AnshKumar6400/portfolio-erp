import 'server-only';
import { appNotification } from '@/db/schema';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { sendPushToUserId } from '@/lib/web-push';

export interface NotifyPayload {
  title: string;
  body: string;
  url?: string;
  /** Free-form category used by the in-app feed for grouping/icons. */
  type?: string;
}

/**
 * Fan-out an in-app notification + web push to one or more app users.
 *
 * Each channel is best-effort and independently guarded so one failing channel
 * never blocks the others. Email is intentionally NOT handled here — callers
 * that need to reach external clients send it via `@/lib/mailer`, because the
 * recipient is a contact (which may not have an app-user row).
 */
export async function notifyUsers(
  userIds: ReadonlyArray<string>,
  payload: NotifyPayload,
): Promise<void> {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return;

  try {
    await db.insert(appNotification).values(
      ids.map((userId) => ({
        userId,
        channel: 'inapp' as const,
        payload,
        sentAt: new Date(),
      })),
    );
  } catch (err) {
    logger.error('notifyUsers: in-app insert failed', { error: err });
  }

  await Promise.all(
    ids.map((userId) =>
      sendPushToUserId(userId, {
        title: payload.title,
        body: payload.body,
        url: payload.url,
      }).catch((err) => logger.error('notifyUsers: push failed', { userId, error: err })),
    ),
  );
}
