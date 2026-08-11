'use server';

import { appAuditLog, appOrgConfigOverride } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { getCompanyConfig } from '@/lib/company-config';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { ADMIN_ROLES } from '@/lib/roles';
import { deepMerge, getLatestOverrideRow } from '@/server/queries/company-settings';
import { SETTINGS_SECTIONS, type SettingsSection, sectionSchemas } from '@/server/schemas/settings';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import type { z } from 'zod';

// ---------------------------------------------------------------------------
// Environment guard
// ---------------------------------------------------------------------------

function assertNotLocked() {
  if (process.env.SETTINGS_LOCKED === 'true') {
    throw new Error('SETTINGS_LOCKED: Settings writes are temporarily disabled by super-admin.');
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Compute a simple diff between before and after objects (key-level, not deep).
 * Returns an array of RFC 6902-style patch objects for the audit log.
 */
function computeDiff(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Array<{ op: 'replace' | 'add' | 'remove'; path: string; value?: unknown }> {
  const allKeys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const patches: Array<{ op: 'replace' | 'add' | 'remove'; path: string; value?: unknown }> = [];

  for (const key of allKeys) {
    const bVal = before[key];
    const aVal = after[key];
    if (JSON.stringify(bVal) !== JSON.stringify(aVal)) {
      if (!(key in before)) {
        patches.push({ op: 'add', path: `/${key}`, value: aVal });
      } else if (!(key in after)) {
        patches.push({ op: 'remove', path: `/${key}` });
      } else {
        patches.push({ op: 'replace', path: `/${key}`, value: aVal });
      }
    }
  }

  return patches;
}

/** Resolve the acting user's org from their session. */
function getOrgId(session: Awaited<ReturnType<typeof requireRole>>): string {
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No company assigned to your account');
  return orgId;
}

async function getRequestMeta() {
  const h = await headers();
  return {
    ip: h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? 'unknown',
    userAgent: h.get('user-agent') ?? 'unknown',
    requestId: h.get('x-request-id') ?? crypto.randomUUID(),
  };
}

// ---------------------------------------------------------------------------
// updateCompanySettings
// ---------------------------------------------------------------------------

export type UpdateSettingsResult =
  | { ok: true }
  | { ok: false; fieldErrors: Record<string, string[]> }
  | { ok: false; error: string }
  | { ok: false; requiresConfirmation: true; message: string };

/**
 * Update one section of the company config.
 *
 * - Gated by `requireRole(ADMIN_ROLES)`.
 * - Validates `patch` with the section-specific Zod schema.
 * - Deep-merges the validated patch into the existing override row (single-row
 *   pattern: upsert via delete + insert to keep a clean history row).
 * - Writes an audit log row with before/after/diff.
 * - Special: if `section === "gst"` and `eInvoiceApplicable` is being flipped
 *   from `!true` → `true`, returns `{ requiresConfirmation: true }` on first
 *   call. Caller must pass `{ confirmed: true }` on the follow-up call.
 *   Once `true`, subsequent attempts to set it back to `false` return an error.
 */
export async function updateCompanySettings(
  section: SettingsSection,
  rawPatch: unknown,
  options: { confirmed?: boolean } = {},
): Promise<UpdateSettingsResult> {
  assertNotLocked();

  const session = await requireRole(ADMIN_ROLES);
  const orgId = getOrgId(session);
  const meta = await getRequestMeta();

  // --- Schema validation ---
  const schema = sectionSchemas[section];
  const parsed = (schema as z.ZodTypeAny).safeParse(rawPatch);

  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || '_root';
      fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message];
    }
    return { ok: false, fieldErrors };
  }

  const patch = parsed.data as Record<string, unknown>;

  // --- e-invoice one-way flip guard ---
  if (section === 'gst') {
    const fileConfig = await getCompanyConfig();
    const existingOverride = await getLatestOverrideRow(orgId);
    const existingGst = existingOverride
      ? ((existingOverride.patch as Record<string, unknown>).gst as
          | Record<string, unknown>
          | undefined)
      : undefined;

    // Current effective value
    const currentEInvoice =
      existingGst?.eInvoiceApplicable !== undefined
        ? existingGst.eInvoiceApplicable
        : fileConfig.gst.eInvoiceApplicable;

    const incomingEInvoice = (patch as Record<string, unknown>).eInvoiceApplicable;

    // Prevent flip back to false once true
    if (currentEInvoice === true && incomingEInvoice === false) {
      return {
        ok: false,
        error:
          'eInvoiceApplicable cannot be disabled once enabled. Every B2B tax invoice must carry an IRN.',
      };
    }

    // Require confirmation when flipping to true for the first time
    if (currentEInvoice !== true && incomingEInvoice === true && !options.confirmed) {
      return {
        ok: false,
        requiresConfirmation: true,
        message:
          'Once enabled, every B2B tax invoice must carry an IRN. This is irreversible. Proceed?',
      };
    }
  }

  // --- Read existing override for before/after diff ---
  const existingRow = await getLatestOverrideRow(orgId);
  const existingPatch = (existingRow?.patch ?? {}) as Record<string, unknown>;

  const beforeSection = (existingPatch[section] ?? {}) as Record<string, unknown>;
  const afterSection = deepMerge(
    beforeSection as Record<string, unknown>,
    patch as Record<string, unknown>,
  );

  // Build new full patch: preserve other sections, update this section
  const newFullPatch: Record<string, unknown> = {
    ...existingPatch,
    [section]: afterSection,
  };

  const diff = computeDiff(beforeSection, afterSection as Record<string, unknown>);

  // --- Upsert override row (delete old + insert new = clean history) ---
  await db.transaction(async (tx) => {
    // Delete any existing override rows for this org
    await tx.delete(appOrgConfigOverride).where(eq(appOrgConfigOverride.orgId, orgId));

    // Insert the updated row
    await tx.insert(appOrgConfigOverride).values({
      orgId,
      patch: newFullPatch,
      changedBy: session.user.id,
      reason: `Settings update: ${section}`,
    });

    // Write audit log
    await tx.insert(appAuditLog).values({
      userId: session.user.id,
      action: 'settings.update',
      entityType: 'company_override',
      entityId: 'caropet',
      metadata: {
        section,
        before: beforeSection,
        after: afterSection,
        diff,
        ip: meta.ip,
        userAgent: meta.userAgent,
        requestId: meta.requestId,
        actorRole: session.user.role,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  });

  // Revalidate affected paths
  revalidatePath('/(app)/settings', 'layout');
  revalidatePath(`/(app)/settings/${section}`, 'page');
  revalidatePath('/', 'layout');

  logger.info('Company settings updated', {
    actor: session.user.id,
    section,
    keys: Object.keys(patch),
  });

  return { ok: true };
}

// ---------------------------------------------------------------------------
// resetCompanySettings
// ---------------------------------------------------------------------------

export type ResetSettingsResult = { ok: true } | { ok: false; error: string };

/**
 * Reset company settings to file defaults.
 *
 * - If `section` is provided, only that section's keys are removed from the
 *   patch (the row stays, with the section key deleted).
 * - If `section` is omitted, the entire override row is deleted.
 * - Audit-logged in both cases.
 */
export async function resetCompanySettings(
  section?: SettingsSection,
): Promise<ResetSettingsResult> {
  assertNotLocked();

  const session = await requireRole(ADMIN_ROLES);
  const orgId = getOrgId(session);
  const meta = await getRequestMeta();

  const existingRow = await getLatestOverrideRow(orgId);

  if (!existingRow) {
    // Nothing to reset
    return { ok: true };
  }

  const existingPatch = existingRow.patch as Record<string, unknown>;

  await db.transaction(async (tx) => {
    if (section) {
      // Remove only the specified section key from the patch
      const beforeSection = (existingPatch[section] ?? {}) as Record<string, unknown>;
      const { [section]: _removed, ...remainingPatch } = existingPatch;

      // Delete old row and insert updated patch (without the section)
      await tx.delete(appOrgConfigOverride).where(eq(appOrgConfigOverride.orgId, orgId));

      if (Object.keys(remainingPatch).length > 0) {
        await tx.insert(appOrgConfigOverride).values({
          orgId,
          patch: remainingPatch,
          changedBy: session.user.id,
          reason: `Settings reset: ${section}`,
        });
      }

      await tx.insert(appAuditLog).values({
        userId: session.user.id,
        action: 'settings.reset',
        entityType: 'company_override',
        entityId: 'caropet',
        metadata: {
          section,
          before: beforeSection,
          after: null,
          diff: [{ op: 'remove', path: `/${section}` }],
          ip: meta.ip,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
          actorRole: session.user.role,
        },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    } else {
      // Full reset — delete entire override row
      await tx.delete(appOrgConfigOverride).where(eq(appOrgConfigOverride.orgId, orgId));

      await tx.insert(appAuditLog).values({
        userId: session.user.id,
        action: 'settings.reset_all',
        entityType: 'company_override',
        entityId: 'caropet',
        metadata: {
          section: null,
          before: existingPatch,
          after: null,
          diff: SETTINGS_SECTIONS.map((s) => ({ op: 'remove', path: `/${s}` })),
          ip: meta.ip,
          userAgent: meta.userAgent,
          requestId: meta.requestId,
          actorRole: session.user.role,
        },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    }
  });

  revalidatePath('/(app)/settings', 'layout');
  revalidatePath('/', 'layout');

  logger.info('Company settings reset', {
    actor: session.user.id,
    section: section ?? 'all',
  });

  return { ok: true };
}
