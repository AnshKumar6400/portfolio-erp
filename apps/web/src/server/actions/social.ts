'use server';

import { appKudos, appPointsEvent, users } from '@/db/schema';
import { auth, requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { ADMIN_ROLES } from '@/lib/roles';
import { and, eq, gte } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

const DAY_MS = 86_400_000;
const MAX_KUDOS_MESSAGE = 280;

/** Give kudos to a teammate. Any signed-in user; one per recipient per day. */
export async function giveKudos(toUserId: string, message: string): Promise<{ id: string }> {
  const session = await auth();
  const fromUserId = session?.user?.id;
  if (!fromUserId) throw new Error('Not signed in');
  const orgId = session?.user?.orgId;
  if (!orgId) throw new Error('No company assigned to your account');

  if (!toUserId || toUserId === fromUserId) throw new Error('Pick a teammate to thank');
  const msg = (message ?? '').trim().slice(0, MAX_KUDOS_MESSAGE);

  const [recipient] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, toUserId), eq(users.orgId, orgId), eq(users.isActive, true)))
    .limit(1);
  if (!recipient) throw new Error('Pick an active teammate in your company');

  // One kudos to the same person per day — keeps recognition meaningful (and unfarmable).
  const since = new Date(Date.now() - DAY_MS);
  const recent = await db
    .select({ id: appKudos.id })
    .from(appKudos)
    .where(
      and(
        eq(appKudos.fromUserId, fromUserId),
        eq(appKudos.toUserId, toUserId),
        gte(appKudos.createdAt, since),
      ),
    )
    .limit(1);
  if (recent.length > 0) throw new Error('You already gave this teammate kudos today');

  const [row] = await db
    .insert(appKudos)
    .values({ orgId, fromUserId, toUserId, message: msg || null })
    .returning({ id: appKudos.id });
  if (!row) throw new Error('Could not save kudos');

  revalidatePath('/kudos');
  revalidatePath('/me');
  return { id: row.id };
}

/** Grant a surprise / manual XP bonus. CEO only. */
export async function awardBonus(
  toUserId: string,
  points: number,
  note?: string,
): Promise<{ id: string }> {
  const session = await requireRole(ADMIN_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No company assigned to your account');

  if (!toUserId) throw new Error('Pick a teammate');
  const pts = Math.round(Number(points));
  if (!Number.isFinite(pts) || pts <= 0 || pts > 1000)
    throw new Error('Points must be between 1 and 1000');

  const [recipient] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, toUserId), eq(users.orgId, orgId), eq(users.isActive, true)))
    .limit(1);
  if (!recipient) throw new Error('Pick an active teammate in your company');

  const [row] = await db
    .insert(appPointsEvent)
    .values({
      orgId,
      userId: toUserId,
      kind: 'bonus',
      points: pts,
      note: note?.trim() || null,
      createdBy: session.user.id,
    })
    .returning({ id: appPointsEvent.id });
  if (!row) throw new Error('Could not award bonus');

  revalidatePath('/leaderboard');
  revalidatePath('/me');
  return { id: row.id };
}
