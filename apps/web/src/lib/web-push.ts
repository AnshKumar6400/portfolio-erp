import { appPushSubscription } from '@/db/schema';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { eq } from 'drizzle-orm';
import webpush from 'web-push';

// Build workers intentionally use partial environment validation. Configure Web
// Push only when all VAPID values exist so route evaluation remains safe in that
// context (and when an installation has not enabled browser notifications yet).
const vapidConfigured = Boolean(env.VAPID_SUBJECT && env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
if (vapidConfigured) {
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
}

type PushSubscription = {
  endpoint: string;
  p256dh: string;
  authKey: string;
};

type PushPayload = {
  title: string;
  body: string;
  url?: string;
};

export async function sendPushNotification(
  subscription: PushSubscription,
  payload: PushPayload,
): Promise<void> {
  if (!vapidConfigured) return;
  try {
    await webpush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh,
          auth: subscription.authKey,
        },
      },
      JSON.stringify(payload),
    );
  } catch (err) {
    logger.error('web-push: sendNotification failed', {
      endpoint: subscription.endpoint,
      error: err,
    });
  }
}

export async function sendPushToUserId(userId: string, payload: PushPayload): Promise<void> {
  if (!vapidConfigured) return;
  const subscriptions = await db
    .select()
    .from(appPushSubscription)
    .where(eq(appPushSubscription.userId, userId));

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.authKey,
            },
          },
          JSON.stringify(payload),
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 410) {
          // Subscription expired or unsubscribed — remove from DB
          await db
            .delete(appPushSubscription)
            .where(eq(appPushSubscription.endpoint, sub.endpoint));
          logger.info('web-push: removed expired subscription', { endpoint: sub.endpoint });
        } else {
          logger.error('web-push: sendPushToUserId failed', {
            endpoint: sub.endpoint,
            error: err,
          });
        }
      }
    }),
  );
}
