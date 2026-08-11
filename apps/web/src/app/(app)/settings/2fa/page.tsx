import { PageHeader } from '@/components/ui';
import { users } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { TwoFaPanel } from './_TwoFaPanel';

export const metadata: Metadata = { title: '2FA Settings' };
export const dynamic = 'force-dynamic';

export default async function TwoFaPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const [user] = await db
    .select({ totpEnabled: users.totpEnabled, totpSecret: users.totpSecret })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Settings"
        title="Two-factor authentication"
        description="Add an extra layer of security to your account using an authenticator app."
      />
      <TwoFaPanel enabled={user?.totpEnabled ?? false} hasSecret={!!user?.totpSecret} />
    </div>
  );
}
