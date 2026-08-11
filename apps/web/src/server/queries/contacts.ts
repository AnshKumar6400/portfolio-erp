import 'server-only';
import { appContact } from '@/db/schema';
import { db } from '@/lib/db';
import { and, desc, eq } from 'drizzle-orm';

export type ContactRow = typeof appContact.$inferSelect;

export async function listContacts(organizationId: string, orgId: string): Promise<ContactRow[]> {
  return db
    .select()
    .from(appContact)
    .where(and(eq(appContact.organizationId, organizationId), eq(appContact.orgId, orgId)))
    .orderBy(desc(appContact.isPrimary), desc(appContact.createdAt));
}

export async function getPrimaryContact(
  organizationId: string,
  orgId: string,
): Promise<ContactRow | null> {
  const [c] = await db
    .select()
    .from(appContact)
    .where(
      and(
        eq(appContact.organizationId, organizationId),
        eq(appContact.orgId, orgId),
        eq(appContact.isPrimary, true),
      ),
    )
    .limit(1);
  return c ?? null;
}

export async function getContactByEmail(email: string, orgId: string): Promise<ContactRow | null> {
  const [c] = await db
    .select()
    .from(appContact)
    .where(
      and(eq(appContact.email, email), eq(appContact.orgId, orgId), eq(appContact.isActive, true)),
    )
    .limit(1);
  return c ?? null;
}
