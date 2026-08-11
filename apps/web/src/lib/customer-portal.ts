import 'server-only';

import { appContact } from '@/db/schema';
import { db } from '@/lib/db';
import { and, eq } from 'drizzle-orm';

type PortalUser = {
  email?: string | null;
  orgId?: string;
};

/**
 * Resolve a customer portal user to an active contact in the tenant carried by
 * their authenticated session. Client sessions have no customer-organization
 * claim, so the contact record remains the source of truth for that mapping.
 *
 * Do not fall back to an application-wide tenant constant here: that can leak
 * a similarly-addressed contact in a different tenant as the app grows beyond
 * its seeded single-tenant setup.
 */
export async function getVerifiedCustomerPortalContact(user: PortalUser) {
  if (!user.email || !user.orgId) return null;

  const [contact] = await db
    .select({
      id: appContact.id,
      organizationId: appContact.organizationId,
      orgId: appContact.orgId,
    })
    .from(appContact)
    .where(
      and(
        eq(appContact.email, user.email),
        eq(appContact.orgId, user.orgId),
        eq(appContact.isActive, true),
      ),
    )
    .limit(1);

  return contact ?? null;
}
