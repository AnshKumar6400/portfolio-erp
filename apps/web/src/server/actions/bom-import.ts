// apps/web/src/server/actions/bom-import.ts
'use server';
import 'server-only';

import { appBomLine, appBomVersion, appItem, appProject } from '@/db/schema';
import { requireRole } from '@/lib/auth';
import type { ParsedBomRow } from '@/lib/bom-csv-parser';
import { db } from '@/lib/db';
import { INTERNAL_ROLES } from '@/lib/roles';
import { and, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';

export interface MpnMatch {
  mpn: string;
  itemId: string | null;
  itemCode: string | null;
  itemName: string | null;
  uom: string | null;
  defaultRate: number;
}

// Internal helper — resolves mpns against org's inventory. No auth.
async function resolveMpns(orgId: string, mpns: string[]): Promise<MpnMatch[]> {
  if (mpns.length === 0) return [];

  const allItems = await db
    .select({
      id: appItem.id,
      code: appItem.code,
      name: appItem.name,
      uom: appItem.uom,
      defaultRate: appItem.defaultRate,
      mpnRefs: appItem.mpnRefs,
    })
    .from(appItem)
    .where(and(eq(appItem.orgId, orgId), eq(appItem.isActive, true)));

  // Build lowercase(mpn) → item map from all items' mpnRefs arrays.
  const byMpn = new Map<string, (typeof allItems)[number]>();
  for (const item of allItems) {
    const refs = Array.isArray(item.mpnRefs) ? (item.mpnRefs as { mpn?: string }[]) : [];
    for (const ref of refs) {
      if (ref.mpn) byMpn.set(ref.mpn.toLowerCase(), item);
    }
  }

  return mpns.map((mpn) => {
    const match = byMpn.get(mpn.toLowerCase());
    return {
      mpn,
      itemId: match?.id ?? null,
      itemCode: match?.code ?? null,
      itemName: match?.name ?? null,
      uom: match?.uom ?? null,
      defaultRate: match ? Number(match.defaultRate ?? 0) : 0,
    };
  });
}

/** Match a list of MPN strings against the org's inventory. Called from the import dialog preview step. */
export async function matchMpns(projectId: string, mpns: string[]): Promise<MpnMatch[]> {
  const session = await requireRole(INTERNAL_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('Organization context is required');
  // Confirm project belongs to org (prevents leaking matches across orgs).
  const [proj] = await db
    .select({ id: appProject.id })
    .from(appProject)
    .where(and(eq(appProject.id, projectId), eq(appProject.orgId, orgId)))
    .limit(1);
  if (!proj) throw new Error('Project not found');
  return resolveMpns(orgId, mpns);
}

/**
 * Create a new EBOM version for a project from parsed CSV rows.
 * `overrides` maps lowercase(mpn) → itemId for user-corrected matches.
 */
export async function importEbom(
  projectId: string,
  rows: ParsedBomRow[],
  overrides: Record<string, string>,
): Promise<{ versionId: string }> {
  const session = await requireRole(INTERNAL_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('Organization context is required');

  const [proj] = await db
    .select({ id: appProject.id })
    .from(appProject)
    .where(and(eq(appProject.id, projectId), eq(appProject.orgId, orgId)))
    .limit(1);
  if (!proj) throw new Error('Project not found');
  if (rows.length === 0) throw new Error('No rows to import');

  // Resolve MPNs then apply user overrides (done outside transaction — read-only).
  const uniqueMpns = [...new Set(rows.map((r) => r.mpn).filter((m): m is string => !!m))];
  const matches = await resolveMpns(orgId, uniqueMpns);
  const itemByMpn = new Map<string, string>();
  for (const m of matches) {
    if (m.itemId) itemByMpn.set(m.mpn.toLowerCase(), m.itemId);
  }
  // Validate override itemIds are org-owned before applying (IDOR guard).
  const overrideIds = [...new Set(Object.values(overrides).filter(Boolean))];
  if (overrideIds.length > 0) {
    const validItems = await db
      .select({ id: appItem.id })
      .from(appItem)
      .where(and(eq(appItem.orgId, orgId), inArray(appItem.id, overrideIds)));
    const validIds = new Set(validItems.map((r) => r.id));
    for (const [mpn, itemId] of Object.entries(overrides)) {
      if (itemId && validIds.has(itemId)) itemByMpn.set(mpn.toLowerCase(), itemId);
    }
  }

  // Wrap revision-compute + insert in a transaction to prevent race conditions.
  const { versionId } = await db.transaction(async (tx) => {
    // Compute next EBOM revision number inside the transaction.
    const existing = await tx
      .select({ revision: appBomVersion.revision })
      .from(appBomVersion)
      .where(and(eq(appBomVersion.projectId, projectId), eq(appBomVersion.kind, 'EBOM')));
    const nextRevision =
      existing.length > 0 ? Math.max(...existing.map((e) => e.revision ?? 1)) + 1 : 1;

    // Create EBOM version.
    const [ver] = await tx
      .insert(appBomVersion)
      .values({
        projectId,
        version: '1',
        kind: 'EBOM',
        revision: nextRevision,
        createdBy: session.user.id,
      })
      .returning({ id: appBomVersion.id });
    if (!ver) throw new Error('Failed to create EBOM version');
    const versionId = ver.id;

    // Insert lines.
    await tx.insert(appBomLine).values(
      rows.map((r) => ({
        versionId,
        itemId: r.mpn ? (itemByMpn.get(r.mpn.toLowerCase()) ?? null) : null,
        refDes: r.refDes ?? null,
        mpn: r.mpn ?? null,
        manufacturer: r.manufacturer ?? null,
        description: r.description ?? null,
        qty: String(r.qty),
      })),
    );

    return { versionId };
  });

  revalidatePath(`/projects/${projectId}`);
  return { versionId };
}

/**
 * Copy all lines from an EBOM version into a new MBOM revision.
 * If an MBOM already exists for the project, bumps the revision number.
 */
export async function promoteEbomToMbom(ebomVersionId: string, projectId: string): Promise<void> {
  const session = await requireRole(INTERNAL_ROLES);
  const orgId = session.user.orgId;
  if (!orgId) throw new Error('Organization context is required');

  const [proj] = await db
    .select({ id: appProject.id })
    .from(appProject)
    .where(and(eq(appProject.id, projectId), eq(appProject.orgId, orgId)))
    .limit(1);
  if (!proj) throw new Error('Project not found');

  const [ebom] = await db
    .select()
    .from(appBomVersion)
    .where(
      and(
        eq(appBomVersion.id, ebomVersionId),
        eq(appBomVersion.projectId, projectId),
        eq(appBomVersion.kind, 'EBOM'),
      ),
    )
    .limit(1);
  if (!ebom) throw new Error('EBOM version not found');

  const ebomLines = await db
    .select()
    .from(appBomLine)
    .where(eq(appBomLine.versionId, ebomVersionId));

  // Wrap revision-compute + insert in a transaction to prevent race conditions.
  await db.transaction(async (tx) => {
    const existingMbom = await tx
      .select({ revision: appBomVersion.revision })
      .from(appBomVersion)
      .where(and(eq(appBomVersion.projectId, projectId), eq(appBomVersion.kind, 'MBOM')));
    const nextRevision =
      existingMbom.length > 0 ? Math.max(...existingMbom.map((e) => e.revision ?? 1)) + 1 : 1;

    const [mbom] = await tx
      .insert(appBomVersion)
      .values({
        projectId,
        version: '1',
        kind: 'MBOM',
        revision: nextRevision,
        parentVersionId: ebomVersionId,
        createdBy: session.user.id,
      })
      .returning({ id: appBomVersion.id });

    if (!mbom) throw new Error('Failed to create MBOM version');

    if (ebomLines.length > 0) {
      await tx.insert(appBomLine).values(
        ebomLines.map((l) => ({
          versionId: mbom.id,
          itemId: l.itemId,
          refDes: l.refDes,
          mpn: l.mpn,
          manufacturer: l.manufacturer,
          description: l.description,
          qty: l.qty,
          unitCost: l.unitCost,
          currency: l.currency,
          alternates: l.alternates,
          hsnSac: l.hsnSac,
        })),
      );
    }
  });

  revalidatePath(`/projects/${projectId}`);
}
