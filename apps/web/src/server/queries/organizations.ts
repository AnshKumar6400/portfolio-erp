import 'server-only';
import { appContact, appOrganization } from '@/db/schema';
import { db } from '@/lib/db';
import { and, desc, eq, ilike, sql } from 'drizzle-orm';

export type OrganizationRow = typeof appOrganization.$inferSelect;

export interface ListOrganizationsOptions {
  orgId: string;
  role?: 'customer' | 'supplier';
  search?: string;
  includeInactive?: boolean;
}

export async function listOrganizations(opts: ListOrganizationsOptions) {
  const { orgId, role, search, includeInactive = false } = opts;
  const conditions = [eq(appOrganization.orgId, orgId)];
  if (!includeInactive) conditions.push(eq(appOrganization.isActive, true));
  if (role === 'customer') conditions.push(eq(appOrganization.isCustomer, true));
  if (role === 'supplier') conditions.push(eq(appOrganization.isSupplier, true));
  if (search?.trim()) conditions.push(ilike(appOrganization.legalName, `%${search.trim()}%`));

  const orgs = await db
    .select()
    .from(appOrganization)
    .where(and(...conditions))
    .orderBy(desc(appOrganization.createdAt));

  const counts = await db
    .select({ organizationId: appContact.organizationId, c: sql<number>`count(*)::int` })
    .from(appContact)
    .where(and(eq(appContact.orgId, orgId), eq(appContact.isActive, true)))
    .groupBy(appContact.organizationId);
  const countMap = new Map(counts.map((r) => [r.organizationId, Number(r.c)]));

  return orgs.map((o) => ({ ...o, contactCount: countMap.get(o.id) ?? 0 }));
}

export async function getOrganization(id: string, orgId: string): Promise<OrganizationRow | null> {
  const [org] = await db
    .select()
    .from(appOrganization)
    .where(and(eq(appOrganization.id, id), eq(appOrganization.orgId, orgId)))
    .limit(1);
  return org ?? null;
}
