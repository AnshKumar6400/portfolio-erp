import { appPushSubscription } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';

/**
 * Web Push subscription registration.
 * Client posts the browser-issued PushSubscription JSON after subscribing.
 */

const bodySchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'UNAUTHENTICATED' }, { status: 401 });
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ ok: false, error: 'INVALID_BODY' }, { status: 400 });
  }

  const userAgent = request.headers.get('user-agent') ?? null;

  const existing = await db.query.appPushSubscription.findFirst({
    where: eq(appPushSubscription.endpoint, body.endpoint),
  });

  if (existing) {
    await db
      .update(appPushSubscription)
      .set({
        p256dh: body.keys.p256dh,
        authKey: body.keys.auth,
        userAgent,
        lastUsedAt: new Date(),
      })
      .where(eq(appPushSubscription.id, existing.id));
  } else {
    await db.insert(appPushSubscription).values({
      userId: session.user.id,
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      authKey: body.keys.auth,
      userAgent,
    });
  }

  logger.info('Push subscription stored', { userId: session.user.id });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'UNAUTHENTICATED' }, { status: 401 });
  }

  const url = new URL(request.url);
  const endpoint = url.searchParams.get('endpoint');
  if (!endpoint) {
    return NextResponse.json({ ok: false, error: 'MISSING_ENDPOINT' }, { status: 400 });
  }

  await db.delete(appPushSubscription).where(eq(appPushSubscription.endpoint, endpoint));
  return NextResponse.json({ ok: true });
}

export const dynamic = 'force-dynamic';
