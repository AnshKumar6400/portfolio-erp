'use server';

import {
  appBomLine,
  appBomVersion,
  appItem,
  appProject,
  appStockBin,
  appStockReservation,
} from '@/db/schema';
import { requireRole } from '@/lib/auth';
import { db } from '@/lib/db';
import { getMainLocationId, postStockMovementTx } from '@/lib/inventory-ledger';
import { INTERNAL_ROLES } from '@/lib/roles';
import { and, desc, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

/**
 * Project components / BOM — Phase 1a (write side).
 *
 * Engineers/PM/CEO add inventory items as a project's BOM components. A default
 * MBOM version is created lazily on the first add, so the versioning model stays
 * invisible for now. Internal only — never exposed to the client portal.
 */

const BOM_ROLES = INTERNAL_ROLES;

async function assertProjectInOrg(projectId: string, orgId: string): Promise<void> {
  const [project] = await db
    .select({ id: appProject.id })
    .from(appProject)
    .where(and(eq(appProject.id, projectId), eq(appProject.orgId, orgId)))
    .limit(1);
  if (!project) throw new Error('Project not found');
}

/** Confirm a BOM line belongs to the given project (via its version). */
async function assertLineInProject(bomLineId: string, projectId: string): Promise<void> {
  const [row] = await db
    .select({ id: appBomLine.id })
    .from(appBomLine)
    .innerJoin(appBomVersion, eq(appBomLine.versionId, appBomVersion.id))
    .where(and(eq(appBomLine.id, bomLineId), eq(appBomVersion.projectId, projectId)))
    .limit(1);
  if (!row) throw new Error('BOM line not found for this project');
}

/** Resolve (or lazily create) the project's MBOM version, returning its id. */
async function ensureMbomVersion(projectId: string, userId: string): Promise<string> {
  const [existing] = await db
    .select({ id: appBomVersion.id })
    .from(appBomVersion)
    .where(and(eq(appBomVersion.projectId, projectId), eq(appBomVersion.kind, 'MBOM')))
    .orderBy(desc(appBomVersion.revision), desc(appBomVersion.createdAt))
    .limit(1);
  if (existing) return existing.id;

  const [created] = await db
    .insert(appBomVersion)
    .values({ projectId, version: '1', kind: 'MBOM', revision: 1, createdBy: userId })
    .returning({ id: appBomVersion.id });
  if (!created) throw new Error('Failed to create BOM version');
  return created.id;
}

export interface AddBomComponentInput {
  projectId: string;
  itemId: string;
  qty: number;
  refDes?: string;
}

export async function addBomComponent(input: AddBomComponentInput): Promise<void> {
  const session = await requireRole(BOM_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  await assertProjectInOrg(input.projectId, orgId);

  const qty = Number(input.qty);
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('Quantity must be greater than zero');

  // Snapshot identifying fields from the item so the line is self-describing.
  const [item] = await db
    .select({
      id: appItem.id,
      name: appItem.name,
      hsnSac: appItem.hsnSac,
      mpnRefs: appItem.mpnRefs,
    })
    .from(appItem)
    .where(and(eq(appItem.id, input.itemId), eq(appItem.orgId, orgId)))
    .limit(1);
  if (!item) throw new Error('Item not found');

  const versionId = await ensureMbomVersion(input.projectId, session.user.id);
  const firstMpn = Array.isArray(item.mpnRefs) && item.mpnRefs[0] ? item.mpnRefs[0] : null;

  await db.insert(appBomLine).values({
    versionId,
    itemId: item.id,
    refDes: input.refDes?.trim() || null,
    mpn: firstMpn?.mpn ?? null,
    manufacturer: firstMpn?.manufacturer ?? null,
    description: item.name,
    qty: String(qty),
    hsnSac: item.hsnSac,
  });

  revalidatePath(`/projects/${input.projectId}`);
}

export async function updateBomLineQty(
  bomLineId: string,
  projectId: string,
  qty: number,
): Promise<void> {
  const session = await requireRole(BOM_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  await assertProjectInOrg(projectId, orgId);
  await assertLineInProject(bomLineId, projectId);

  const q = Number(qty);
  if (!Number.isFinite(q) || q <= 0) throw new Error('Quantity must be greater than zero');

  await db
    .update(appBomLine)
    .set({ qty: String(q) })
    .where(eq(appBomLine.id, bomLineId));
  revalidatePath(`/projects/${projectId}`);
}

export async function removeBomLine(bomLineId: string, projectId: string): Promise<void> {
  const session = await requireRole(BOM_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  await assertProjectInOrg(projectId, orgId);
  await assertLineInProject(bomLineId, projectId);

  // Reservations cascade on BOM-line deletion, but the denormalized bin cache
  // does not. Release the active amounts first, under the same line lock used
  // by reserve/issue, so deletion cannot strand unavailable stock.
  await db.transaction(async (tx) => {
    const [line] = await tx
      .select({ id: appBomLine.id, itemId: appBomLine.itemId })
      .from(appBomLine)
      .where(eq(appBomLine.id, bomLineId))
      .for('update')
      .limit(1);
    if (!line) throw new Error('BOM line not found');

    const active = await tx
      .select({ qty: appStockReservation.qty, locationId: appStockReservation.locationId })
      .from(appStockReservation)
      .where(
        and(eq(appStockReservation.bomLineId, bomLineId), eq(appStockReservation.status, 'active')),
      );
    for (const reservation of active) {
      if (!line.itemId || !reservation.locationId) continue;
      await tx
        .update(appStockBin)
        .set({
          reserved: sql`GREATEST(${appStockBin.reserved} - ${num(reservation.qty)}, 0)`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(appStockBin.orgId, orgId),
            eq(appStockBin.itemId, line.itemId),
            eq(appStockBin.locationId, reservation.locationId),
          ),
        );
    }
    await tx.delete(appBomLine).where(eq(appBomLine.id, bomLineId));
  });
  revalidatePath(`/projects/${projectId}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Phase 2/3 — reserve / release / issue a BOM line's stock. app_stock_bin.reserved
// = Σ active reservations per (item, location); kept in sync here. MAIN store.
// ─────────────────────────────────────────────────────────────────────────────

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;

async function getProjectLine(
  bomLineId: string,
  projectId: string,
): Promise<{ id: string; itemId: string | null; qty: number }> {
  const [row] = await db
    .select({ id: appBomLine.id, itemId: appBomLine.itemId, qty: appBomLine.qty })
    .from(appBomLine)
    .innerJoin(appBomVersion, eq(appBomLine.versionId, appBomVersion.id))
    .where(and(eq(appBomLine.id, bomLineId), eq(appBomVersion.projectId, projectId)))
    .limit(1);
  if (!row) throw new Error('BOM line not found for this project');
  return { id: row.id, itemId: row.itemId, qty: num(row.qty) };
}

/** Reserve the line's unmet need (capped at available) at the MAIN store. */
export async function reserveBomLine(bomLineId: string, projectId: string): Promise<void> {
  const session = await requireRole(BOM_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  await assertProjectInOrg(projectId, orgId);
  const line = await getProjectLine(bomLineId, projectId);
  if (!line.itemId) throw new Error('This is a free-text line — no stock item to reserve');

  const mainLoc = await getMainLocationId(orgId);
  if (!mainLoc) throw new Error('No MAIN store configured (apply migration 0016)');

  const itemId = line.itemId;
  await db.transaction(async (tx) => {
    // Serialise all lifecycle changes for this line. The bin lock below also
    // serialises reservations for different lines competing for the same item.
    await tx
      .select({ id: appBomLine.id })
      .from(appBomLine)
      .where(eq(appBomLine.id, bomLineId))
      .for('update');
    // Re-check availability under a row lock: the pre-check above read
    // availability outside any transaction, so two concurrent reservations on
    // the same (item, location) could each see the same headroom and together
    // over-reserve. Locking the bin serialises them and re-caps to what's
    // actually free right now.
    const [bin] = await tx
      .select({ onHand: appStockBin.onHand, reserved: appStockBin.reserved })
      .from(appStockBin)
      .where(
        and(
          eq(appStockBin.orgId, orgId),
          eq(appStockBin.itemId, itemId),
          eq(appStockBin.locationId, mainLoc),
        ),
      )
      .for('update')
      .limit(1);

    const activeNow = await tx
      .select({ qty: appStockReservation.qty })
      .from(appStockReservation)
      .where(
        and(eq(appStockReservation.bomLineId, bomLineId), eq(appStockReservation.status, 'active')),
      );
    const consumedNow = await tx
      .select({ qty: appStockReservation.qty })
      .from(appStockReservation)
      .where(
        and(
          eq(appStockReservation.bomLineId, bomLineId),
          eq(appStockReservation.status, 'consumed'),
        ),
      );
    const availableNow = Number(bin?.onHand ?? 0) - Number(bin?.reserved ?? 0);
    const wantNow = Math.max(
      0,
      line.qty -
        activeNow.reduce((sum, r) => sum + num(r.qty), 0) -
        consumedNow.reduce((sum, r) => sum + num(r.qty), 0),
    );
    const finalQty = Math.min(wantNow, availableNow);
    if (finalQty <= 0) {
      throw new Error('Nothing to reserve — no available stock or already reserved');
    }

    await tx.insert(appStockReservation).values({
      orgId,
      itemId,
      locationId: mainLoc,
      projectId,
      bomLineId,
      qty: finalQty.toFixed(3),
      status: 'active',
      createdBy: session.user.id,
    });
    await tx
      .update(appStockBin)
      .set({ reserved: sql`${appStockBin.reserved} + ${finalQty}`, updatedAt: new Date() })
      .where(
        and(
          eq(appStockBin.orgId, orgId),
          eq(appStockBin.itemId, itemId),
          eq(appStockBin.locationId, mainLoc),
        ),
      );
  });
  revalidatePath(`/projects/${projectId}`);
}

/** Release all active reservations for a line, freeing the reserved stock. */
export async function releaseBomLine(bomLineId: string, projectId: string): Promise<void> {
  const session = await requireRole(BOM_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  await assertProjectInOrg(projectId, orgId);
  const line = await getProjectLine(bomLineId, projectId);

  await db.transaction(async (tx) => {
    await tx
      .select({ id: appBomLine.id })
      .from(appBomLine)
      .where(eq(appBomLine.id, bomLineId))
      .for('update');
    const currentActive = await tx
      .select({ qty: appStockReservation.qty, locationId: appStockReservation.locationId })
      .from(appStockReservation)
      .where(
        and(eq(appStockReservation.bomLineId, bomLineId), eq(appStockReservation.status, 'active')),
      );
    await tx
      .update(appStockReservation)
      .set({ status: 'released' })
      .where(
        and(eq(appStockReservation.bomLineId, bomLineId), eq(appStockReservation.status, 'active')),
      );
    for (const r of currentActive) {
      if (!r.locationId || !line.itemId) continue;
      await tx
        .update(appStockBin)
        .set({
          reserved: sql`GREATEST(${appStockBin.reserved} - ${num(r.qty)}, 0)`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(appStockBin.orgId, orgId),
            eq(appStockBin.itemId, line.itemId),
            eq(appStockBin.locationId, r.locationId),
          ),
        );
    }
  });
  revalidatePath(`/projects/${projectId}`);
}

/** Issue/consume the line's unmet quantity from MAIN stock (build_consume),
 *  marking its active reservation consumed. */
export async function issueBomLine(bomLineId: string, projectId: string): Promise<void> {
  const session = await requireRole(BOM_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('No org');
  await assertProjectInOrg(projectId, orgId);
  const line = await getProjectLine(bomLineId, projectId);
  if (!line.itemId) throw new Error('This is a free-text line — no stock item to issue');
  const itemId = line.itemId;

  const mainLoc = await getMainLocationId(orgId);
  if (!mainLoc) throw new Error('No MAIN store configured (apply migration 0016)');

  await db.transaction(async (tx) => {
    // The line lock prevents a simultaneous release/reserve/issue. The bin
    // lock prevents another BOM line from consuming this stock meanwhile.
    const [lockedLine] = await tx
      .select({ qty: appBomLine.qty })
      .from(appBomLine)
      .where(eq(appBomLine.id, bomLineId))
      .for('update')
      .limit(1);
    if (!lockedLine) throw new Error('BOM line not found');
    const reservations = await tx
      .select({ id: appStockReservation.id, qty: appStockReservation.qty })
      .from(appStockReservation)
      .where(
        and(eq(appStockReservation.bomLineId, bomLineId), eq(appStockReservation.status, 'active')),
      )
      .for('update');
    const consumed = await tx
      .select({ qty: appStockReservation.qty })
      .from(appStockReservation)
      .where(
        and(
          eq(appStockReservation.bomLineId, bomLineId),
          eq(appStockReservation.status, 'consumed'),
        ),
      );
    const issueQty = Math.max(
      0,
      num(lockedLine.qty) - consumed.reduce((sum, r) => sum + num(r.qty), 0),
    );
    if (issueQty <= 0) throw new Error('Already fully issued');

    const [bin] = await tx
      .select({ onHand: appStockBin.onHand, rate: appStockBin.valuationRate })
      .from(appStockBin)
      .where(
        and(
          eq(appStockBin.orgId, orgId),
          eq(appStockBin.itemId, itemId),
          eq(appStockBin.locationId, mainLoc),
        ),
      )
      .for('update')
      .limit(1);
    const onHand = num(bin?.onHand);
    if (onHand < issueQty) {
      throw new Error(`Insufficient stock at MAIN (have ${onHand}, need ${issueQty})`);
    }

    // Consume exactly the issued portion. A partially used reservation is
    // split so its still-active remainder remains reflected in bin.reserved.
    let remaining = issueQty;
    let releasedReserved = 0;
    for (const reservation of reservations) {
      if (remaining <= 0) break;
      const qty = num(reservation.qty);
      const consumedQty = Math.min(qty, remaining);
      if (consumedQty === qty) {
        await tx
          .update(appStockReservation)
          .set({ status: 'consumed' })
          .where(eq(appStockReservation.id, reservation.id));
      } else {
        await tx
          .update(appStockReservation)
          .set({ qty: (qty - consumedQty).toFixed(3) })
          .where(eq(appStockReservation.id, reservation.id));
        await tx.insert(appStockReservation).values({
          orgId,
          itemId,
          locationId: mainLoc,
          projectId,
          bomLineId,
          qty: consumedQty.toFixed(3),
          status: 'consumed',
          createdBy: session.user.id,
        });
      }
      remaining -= consumedQty;
      releasedReserved += consumedQty;
    }
    if (releasedReserved > 0) {
      await tx
        .update(appStockBin)
        .set({
          reserved: sql`GREATEST(${appStockBin.reserved} - ${releasedReserved}, 0)`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(appStockBin.orgId, orgId),
            eq(appStockBin.itemId, itemId),
            eq(appStockBin.locationId, mainLoc),
          ),
        );
    }
    await postStockMovementTx(tx, {
      orgId,
      itemId,
      locationId: mainLoc,
      qty: -issueQty,
      kind: 'build_consume',
      unitCost: num(bin?.rate),
      refType: 'project',
      refId: projectId,
      note: 'Issued to project BOM',
      createdBy: session.user.id,
    });
  });
  revalidatePath(`/projects/${projectId}`);
  revalidatePath('/inventory');
}
