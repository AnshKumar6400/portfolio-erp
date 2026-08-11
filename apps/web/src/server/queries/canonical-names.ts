import 'server-only';
import { appItem } from '@/db/schema';
import { db } from '@/lib/db';
import { and, eq, isNotNull } from 'drizzle-orm';

/** Distinct canonical display names for the org's grouped items (for LLM context). */
export async function listCanonicalNames(orgId: string): Promise<string[]> {
  const rows = await db
    .select({ name: appItem.name })
    .from(appItem)
    .where(and(eq(appItem.orgId, orgId), isNotNull(appItem.normalizedName)))
    .orderBy(appItem.name)
    .limit(500);
  return rows.map((r) => r.name);
}
