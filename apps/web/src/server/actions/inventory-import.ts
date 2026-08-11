'use server';

import { appItem, appStockMovement } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { getMainLocationId, postStockMovementTx } from '@/lib/inventory-ledger';
import { logger } from '@/lib/logger';
import {
  type MpnRef,
  mergeMpnRefs,
  mergeRowsByCanonical,
  slugifyCode,
  toNormalizedKey,
} from '@/lib/normalize/canonical';
import { INTERNAL_ROLES } from '@/lib/roles';
import { and, eq, sql } from 'drizzle-orm';
import type { Session } from 'next-auth';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

// NOTE: a 'use server' file may only export async functions, so this schema and
// its inferred type are module-local (not exported).
// Long free-text fields are TRUNCATED to their DB column width rather than
// rejected — a single over-length row from a large/messy import must never
// fail the whole batch. `name` is now `text` (migration 0009) so item names
// are stored in full; the remaining caps match varchar columns / jsonb hygiene.
const capped = (max: number) => (s: string | undefined) => (s == null ? s : s.slice(0, max));

const inventoryImportConfirmSchema = z.object({
  /** Client-generated uuid; makes re-confirming the same import idempotent. */
  importRef: z.string().uuid(),
  // Only accept the server-generated relative PDF path. This keeps the import
  // ledger from becoming a way to smuggle arbitrary storage paths into later
  // attachment handling.
  attachmentPath: z
    .string()
    .regex(/^invoices\/[0-9a-f-]{36}\.pdf$/i, 'Invalid import attachment')
    .optional()
    .transform(capped(255)),
  rows: z
    .array(
      z.object({
        // No length cap: app_item.name is `text`. normalizedName/code are still
        // capped by their helpers (200 / 56) before they hit varchar columns.
        canonicalName: z.string().min(1),
        qty: z.number().positive(),
        unitRate: z.number().nonnegative().optional(),
        hsnSac: z.string().optional().transform(capped(16)),
        mpn: z.string().optional().transform(capped(128)),
        manufacturer: z.string().optional().transform(capped(255)),
      }),
    )
    .min(1, 'At least one row is required'),
});

type InventoryImportConfirmInput = z.infer<typeof inventoryImportConfirmSchema>;

type ConfirmResult = { ok: true; itemsTouched: number } | { ok: false; error: string };

/** Generate a unique global code from a base slug, appending -2, -3, … on collision. */
async function uniqueCode(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  base: string,
): Promise<string> {
  for (let i = 1; i < 100; i++) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    const [hit] = await tx
      .select({ id: appItem.id })
      .from(appItem)
      .where(eq(appItem.code, candidate))
      .limit(1);
    if (!hit) return candidate;
  }
  return `${base}-${Date.now()}`;
}

export async function confirmInventoryImport(
  input: InventoryImportConfirmInput,
): Promise<ConfirmResult> {
  let session: Session;
  try {
    session = await requireRole(INTERNAL_ROLES);
  } catch {
    return { ok: false, error: 'Not authorised' };
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return { ok: false, error: 'No company assigned to your account' };

  const parsed = inventoryImportConfirmSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.errors[0]?.message ?? 'Validation failed' };
  }
  const { importRef, attachmentPath, rows } = parsed.data;

  const seenAt = new Date().toISOString();
  const merged = mergeRowsByCanonical(rows);
  const locationId = await getMainLocationId(orgId);

  try {
    const itemsTouched = await db.transaction(async (tx) => {
      // The first movement check alone is racy: two confirmations can both see
      // no rows and post the same multi-line import. A transaction-scoped
      // advisory lock is keyed by org + client import UUID and disappears on
      // commit/rollback, with no persistent lock rows to clean up.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${orgId}:${importRef}`}, 0))`,
      );
      // Idempotency: if this import was already posted, do nothing.
      const existing = await tx
        .select({ id: appStockMovement.id })
        .from(appStockMovement)
        .where(
          and(
            eq(appStockMovement.orgId, orgId),
            eq(appStockMovement.refType, 'inventory_import'),
            eq(appStockMovement.refId, importRef),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        logger.info('Inventory import already posted; skipping', { importRef });
        return 0;
      }

      let count = 0;
      for (const row of merged) {
        const key = toNormalizedKey(row.displayName);

        // Find existing item by normalized_name.
        const [found] = await tx
          .select({ id: appItem.id, mpnRefs: appItem.mpnRefs })
          .from(appItem)
          .where(and(eq(appItem.orgId, orgId), eq(appItem.normalizedName, key)))
          .limit(1);

        let itemId: string;
        if (found) {
          itemId = found.id;
          // Append any new mfg# refs. mergeMpnRefs returns the same array ref
          // when nothing is added, so an identity check vs the baseline detects
          // whether a write is actually needed.
          const baseline: MpnRef[] = found.mpnRefs ?? [];
          let refs: MpnRef[] = baseline;
          for (const r of row.refs) refs = mergeMpnRefs(refs, r, seenAt);
          if (refs !== baseline) {
            await tx
              .update(appItem)
              .set({ mpnRefs: refs, updatedAt: new Date() })
              .where(eq(appItem.id, itemId));
          }
        } else {
          const code = await uniqueCode(tx, slugifyCode(row.displayName));
          let refs: MpnRef[] = [];
          for (const r of row.refs) refs = mergeMpnRefs(refs, r, seenAt);
          const [created] = await tx
            .insert(appItem)
            .values({
              orgId,
              code,
              name: row.displayName,
              normalizedName: key,
              type: 'product',
              hsnSac: row.hsnSac?.trim() || '00000000',
              defaultRate: (row.unitRate ?? 0).toFixed(2),
              gstRate: '18',
              businessUnit: 'EMS',
              mpnRefs: refs,
              createdBy: session.user.id,
            })
            .returning({ id: appItem.id });
          itemId =
            created?.id ??
            (() => {
              throw new Error('Insert returned no id');
            })();
        }

        if (locationId) {
          await postStockMovementTx(tx, {
            orgId,
            itemId,
            locationId,
            qty: row.qty,
            kind: 'purchase',
            unitCost: row.unitRate ?? null,
            refType: 'inventory_import',
            refId: importRef,
            note: attachmentPath ?? null,
            createdBy: session.user.id,
          });
        } else {
          await tx.insert(appStockMovement).values({
            orgId,
            itemId,
            qty: row.qty.toFixed(3),
            kind: 'purchase',
            unitCost: row.unitRate != null ? row.unitRate.toFixed(2) : null,
            locationId: null,
            refType: 'inventory_import',
            refId: importRef,
            note: attachmentPath ?? null,
            createdBy: session.user.id,
          });
        }
        count++;
      }
      return count;
    });

    revalidatePath('/inventory');
    return { ok: true, itemsTouched };
  } catch (err) {
    logger.error('confirmInventoryImport failed', { error: err });
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to post import' };
  }
}
