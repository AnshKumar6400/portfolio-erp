import 'server-only';
import { appItem } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, asc, eq } from 'drizzle-orm';

export type ItemRow = typeof appItem.$inferSelect;

export interface ItemListFilters {
  /** Optional org id; resolved from the caller's session when omitted. */
  orgId?: string;
  type?: 'product' | 'service';
  businessUnit?: 'DESIGN' | 'EMS' | 'CONSULTING';
  includeInactive?: boolean;
}

/** Resolve the caller's org from the session; nil-UUID (matches nothing) when absent. */
async function getOrgId(): Promise<string> {
  return (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
}

/** List items for the org, optionally filtered by type and/or business unit. Sorted by code ASC. */
export async function listItems(filters: ItemListFilters = {}): Promise<ItemRow[]> {
  const orgId = filters.orgId ?? (await getOrgId());

  const conditions = [eq(appItem.orgId, orgId)];

  if (!filters.includeInactive) {
    conditions.push(eq(appItem.isActive, true));
  }
  if (filters.type) {
    conditions.push(eq(appItem.type, filters.type));
  }
  if (filters.businessUnit) {
    conditions.push(eq(appItem.businessUnit, filters.businessUnit));
  }

  return db
    .select()
    .from(appItem)
    .where(and(...conditions))
    .orderBy(asc(appItem.code));
}

/** Fetch a single item by id. Returns null if not found or belongs to another org. */
export async function getItemById(id: string): Promise<ItemRow | null> {
  const orgId = await getOrgId();

  const rows = await db
    .select()
    .from(appItem)
    .where(and(eq(appItem.id, id), eq(appItem.orgId, orgId)))
    .limit(1);

  return rows[0] ?? null;
}
