'use server';

import { users } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { authenticator } from 'otplib';

const APP_NAME = 'Rapid Circuitry ERP';

const ALL_STAFF = ['ceo', 'devadmin', 'manager', 'engineer', 'vendor', 'client'] as const;

export async function generate2faSecret(): Promise<{ secret: string; uri: string }> {
  const session = await requireRole(ALL_STAFF);
  const secret = authenticator.generateSecret();
  const uri = authenticator.keyuri(session.user.email ?? session.user.id, APP_NAME, secret);
  // Store secret temporarily in DB (not yet enabled — user must verify first)
  await db
    .update(users)
    .set({ totpSecret: secret, totpEnabled: false })
    .where(eq(users.id, session.user.id));
  return { secret, uri };
}

export async function enable2fa(token: string): Promise<{ ok: true } | { error: string }> {
  const session = await requireRole(ALL_STAFF);
  const [user] = await db
    .select({ totpSecret: users.totpSecret })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!user?.totpSecret) return { error: 'No pending secret. Generate a QR code first.' };

  const valid = authenticator.verify({ token, secret: user.totpSecret });
  if (!valid) return { error: 'Invalid code. Try again.' };

  await db.update(users).set({ totpEnabled: true }).where(eq(users.id, session.user.id));

  revalidatePath('/settings/2fa');
  return { ok: true };
}

export async function disable2fa(): Promise<{ ok: true }> {
  const session = await requireRole(ALL_STAFF);
  await db
    .update(users)
    .set({ totpSecret: null, totpEnabled: false })
    .where(eq(users.id, session.user.id));
  const cookieStore = await cookies();
  cookieStore.delete('totp_verified');
  revalidatePath('/settings/2fa');
  return { ok: true };
}
