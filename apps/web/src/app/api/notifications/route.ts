/**
 * GET  /api/notifications  → recent in-app notifications for the current user
 *                            plus the unread count.
 * POST /api/notifications  → mark all of the user's in-app notifications read.
 */

import { appNotification } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';

interface FeedPayload {
  title?: string;
  body?: string;
  url?: string;
  type?: string;
}

export async function GET() {
  const session = await auth();
  if (!session?.user || session.user.isActive === false) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const rows = await db
    .select({
      id: appNotification.id,
      payload: appNotification.payload,
      readAt: appNotification.readAt,
      createdAt: appNotification.createdAt,
    })
    .from(appNotification)
    .where(and(eq(appNotification.userId, session.user.id), eq(appNotification.channel, 'inapp')))
    .orderBy(desc(appNotification.createdAt))
    .limit(20);

  const items = rows.map((r) => {
    const p = (r.payload ?? {}) as FeedPayload;
    return {
      id: r.id,
      title: p.title ?? 'Notification',
      body: p.body ?? '',
      url: p.url ?? null,
      read: r.readAt !== null,
      createdAt: r.createdAt,
    };
  });

  const unread = items.filter((i) => !i.read).length;
  return NextResponse.json({ ok: true, items, unread });
}

export async function POST() {
  const session = await auth();
  if (!session?.user || session.user.isActive === false) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  await db
    .update(appNotification)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(appNotification.userId, session.user.id),
        eq(appNotification.channel, 'inapp'),
        isNull(appNotification.readAt),
      ),
    );

  return NextResponse.json({ ok: true });
}
