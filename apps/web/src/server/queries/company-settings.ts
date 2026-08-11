import 'server-only';
import { appAuditLog, appOrgConfigOverride } from '@/db/schema';
import { type CompanyConfig, getCompanyConfig } from '@/lib/company-config';
import { db } from '@/lib/db';
import { desc, eq } from 'drizzle-orm';

/**
 * Resolved company config = file default deep-merged with the latest DB
 * override patch (single-row pattern: we always take the most recent row).
 *
 * Callers MUST be server-side (Server Component or Server Action).
 */

export type ResolvedCompanyConfig = CompanyConfig & {
  /** Top-level section keys that have been overridden in the DB. */
  _overriddenSections: string[];
};

export type ConfigOverrideRow = typeof appOrgConfigOverride.$inferSelect;
export type AuditLogRow = typeof appAuditLog.$inferSelect;

// ---------------------------------------------------------------------------
// Deep-merge helpers — immutable, no mutation
// ---------------------------------------------------------------------------

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Deep-merge `override` onto `base`. Arrays in override replace arrays in
 * base (no concat). Returns a new object; neither argument is mutated.
 */
export function deepMerge<T extends Record<string, unknown>>(base: T, override: Partial<T>): T {
  const result: Record<string, unknown> = { ...base };

  for (const key of Object.keys(override) as Array<keyof T>) {
    const baseVal = base[key];
    const overVal = override[key];

    if (isPlainObject(baseVal) && isPlainObject(overVal)) {
      result[key as string] = deepMerge(
        baseVal as Record<string, unknown>,
        overVal as Partial<Record<string, unknown>>,
      );
    } else if (overVal !== undefined) {
      result[key as string] = overVal;
    }
  }

  return result as T;
}

// ---------------------------------------------------------------------------
// Public queries
// ---------------------------------------------------------------------------

/**
 * Returns the fully resolved config (file default + DB override deep-merged)
 * plus metadata about which top-level sections are overridden.
 */
export async function getResolvedCompanyConfig(orgId: string): Promise<ResolvedCompanyConfig> {
  const [fileConfig, overrideRows] = await Promise.all([
    getCompanyConfig(),
    db
      .select()
      .from(appOrgConfigOverride)
      .where(eq(appOrgConfigOverride.orgId, orgId))
      .orderBy(desc(appOrgConfigOverride.changedAt))
      .limit(1),
  ]);

  const overrideRow = overrideRows[0] ?? null;

  if (!overrideRow) {
    return { ...fileConfig, _overriddenSections: [] };
  }

  const patch = overrideRow.patch as Partial<CompanyConfig>;
  const overriddenSections = Object.keys(patch);
  const merged = deepMerge(
    fileConfig as Record<string, unknown>,
    patch as Record<string, unknown>,
  ) as CompanyConfig;

  return { ...merged, _overriddenSections: overriddenSections };
}

/**
 * Returns the raw file default without any DB override applied.
 * Used by the UI to show the "file default" side of the side-by-side display.
 */
export async function getFileDefaultConfig(): Promise<CompanyConfig> {
  return getCompanyConfig();
}

/**
 * Returns the most recent override row for an org, or null if none exists.
 */
export async function getLatestOverrideRow(orgId: string): Promise<ConfigOverrideRow | null> {
  const rows = await db
    .select()
    .from(appOrgConfigOverride)
    .where(eq(appOrgConfigOverride.orgId, orgId))
    .orderBy(desc(appOrgConfigOverride.changedAt))
    .limit(1);

  return rows[0] ?? null;
}

/**
 * Returns recent audit log rows for settings changes.
 */
export async function getSettingsAuditLog(limit = 20): Promise<AuditLogRow[]> {
  return db
    .select()
    .from(appAuditLog)
    .where(eq(appAuditLog.entityType, 'company_override'))
    .orderBy(desc(appAuditLog.createdAt))
    .limit(limit);
}
