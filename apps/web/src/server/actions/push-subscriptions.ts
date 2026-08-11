'use server';

import { appPushSubscription } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { INTERNAL_ROLES } from '@/lib/roles';
import { and, eq } from 'drizzle-orm';

const ALLOWED_ROLES = INTERNAL_ROLES;

export async function getVapidPublicKey(): Promise<string> {
  return env.VAPID_PUBLIC_KEY;
}

export async function savePushSubscription(
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent?: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requireRole(ALLOWED_ROLES);

    await db
      .insert(appPushSubscription)
      .values({
        userId: session.user.id,
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        authKey: sub.keys.auth,
        userAgent: userAgent ?? null,
      })
      .onConflictDoUpdate({
        target: appPushSubscription.endpoint,
        set: { lastUsedAt: new Date() },
      });

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unexpected error',
    };
  }
}

export async function removePushSubscription(endpoint: string): Promise<{ ok: boolean }> {
  try {
    const session = await requireRole(ALLOWED_ROLES);

    await db
      .delete(appPushSubscription)
      .where(
        and(
          eq(appPushSubscription.endpoint, endpoint),
          eq(appPushSubscription.userId, session.user.id),
        ),
      );

    return { ok: true };
  } catch {
    return { ok: false };
  }
}
