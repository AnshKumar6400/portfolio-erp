import 'server-only';

import {
  appBomLine,
  appBomVersion,
  appItem,
  appProject,
  appStockBin,
  appStockMovement,
  appStockReservation,
} from '@/db/schema';
import { db } from '@/lib/db';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';

/**
 * Project components / BOM — Phase 1a (read side).
 *
 * Resolves a project's MBOM (manufacturing BOM) and its lines, joining each
 * line to its inventory item (`app_item`) for code/name/UOM and a **planned**
 * unit cost. Planned cost uses the line's explicit `unit_cost` when set, else
 * the item's `default_rate` (live stock valuation / availability is Phase 1b and
 * needs migration 0016). Free-text MPN lines (no `item_id`) are supported too.
 *
 * Wrapped so that if migration 0019 (the `item_id`/`created_at` columns) is not
 * yet applied, the project page degrades to an empty BOM instead of crashing —
 * same resilience pattern as the finance report.
 */

export interface BomLineView {
  id: string;
  itemId: string | null;
  itemCode: string | null;
  itemName: string | null;
  uom: string | null;
  refDes: string | null;
  mpn: string | null;
  manufacturer: string | null;
  description: string | null;
  qty: number;
  unitCost: number;
  lineCost: number;
  // Phase 1b/2/3 — null on-hand/available means availability is unknown
  // (no stocked item, or bins absent before migration 0016).
  onHand: number | null;
  available: number | null;
  reservedQty: number;
  issuedQty: number;
  short: number;
}

export interface ProjectBom {
  versionId: string | null;
  versionLabel: string | null;
  lines: BomLineView[];
  plannedCost: number;
  /** Actual material cost from build_consume movements issued to the project. */
  actualCost: number;
  /** Whether live availability could be read (bins/migration 0016 present). */
  availabilityKnown: boolean;
  lineCount: number;
}

const EMPTY: ProjectBom = {
  versionId: null,
  versionLabel: null,
  lines: [],
  plannedCost: 0,
  actualCost: 0,
  availabilityKnown: false,
  lineCount: 0,
};

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;

export async function getProjectBom(projectId: string, orgId: string): Promise<ProjectBom> {
  try {
    // Defence in depth: confirm the project belongs to this org.
    const [project] = await db
      .select({ id: appProject.id })
      .from(appProject)
      .where(and(eq(appProject.id, projectId), eq(appProject.orgId, orgId)))
      .limit(1);
    if (!project) return EMPTY;

    // The project's MBOM (latest revision). Phase 1a uses a single MBOM version.
    const [version] = await db
      .select({
        id: appBomVersion.id,
        version: appBomVersion.version,
        kind: appBomVersion.kind,
        revision: appBomVersion.revision,
      })
      .from(appBomVersion)
      .where(and(eq(appBomVersion.projectId, projectId), eq(appBomVersion.kind, 'MBOM')))
      .orderBy(desc(appBomVersion.revision), desc(appBomVersion.createdAt))
      .limit(1);
    if (!version) return EMPTY;

    const rows = await db
      .select({
        id: appBomLine.id,
        itemId: appBomLine.itemId,
        refDes: appBomLine.refDes,
        mpn: appBomLine.mpn,
        manufacturer: appBomLine.manufacturer,
        description: appBomLine.description,
        qty: appBomLine.qty,
        unitCost: appBomLine.unitCost,
        itemCode: appItem.code,
        itemName: appItem.name,
        uom: appItem.uom,
        defaultRate: appItem.defaultRate,
      })
      .from(appBomLine)
      .leftJoin(appItem, eq(appBomLine.itemId, appItem.id))
      .where(eq(appBomLine.versionId, version.id))
      .orderBy(asc(appBomLine.createdAt));

    const lines: BomLineView[] = rows.map((r) => {
      const qty = num(r.qty);
      // Planned unit cost: explicit line cost wins, else the item's default rate.
      const unitCost = r.unitCost != null ? num(r.unitCost) : num(r.defaultRate);
      return {
        id: r.id,
        itemId: r.itemId,
        itemCode: r.itemCode,
        itemName: r.itemName,
        uom: r.uom,
        refDes: r.refDes,
        mpn: r.mpn,
        manufacturer: r.manufacturer,
        description: r.description,
        qty,
        unitCost,
        lineCost: qty * unitCost,
        onHand: null as number | null,
        available: null as number | null,
        reservedQty: 0,
        issuedQty: 0,
        short: 0,
      };
    });

    // ── Phase 1b/2/3 enrichment: availability, reservations, issued ──────────
    const itemIds = [...new Set(lines.map((l) => l.itemId).filter((x): x is string => !!x))];
    const onHandByItem = new Map<string, number>();
    const reservedByItem = new Map<string, number>();
    let availabilityKnown = false;
    if (itemIds.length > 0) {
      try {
        const bins = await db
          .select({
            itemId: appStockBin.itemId,
            onHand: appStockBin.onHand,
            reserved: appStockBin.reserved,
          })
          .from(appStockBin)
          .where(and(eq(appStockBin.orgId, orgId), inArray(appStockBin.itemId, itemIds)));
        for (const b of bins) {
          onHandByItem.set(b.itemId, (onHandByItem.get(b.itemId) ?? 0) + num(b.onHand));
          reservedByItem.set(b.itemId, (reservedByItem.get(b.itemId) ?? 0) + num(b.reserved));
        }
        availabilityKnown = true;
      } catch {
        /* bins/warehouse absent (pre-0016) — leave availability unknown */
      }
    }

    // Per-line reservations (active) + issued (consumed).
    const reservedByLine = new Map<string, number>();
    const issuedByLine = new Map<string, number>();
    try {
      const lineIds = lines.map((l) => l.id);
      if (lineIds.length > 0) {
        const res = await db
          .select({
            bomLineId: appStockReservation.bomLineId,
            status: appStockReservation.status,
            qty: appStockReservation.qty,
          })
          .from(appStockReservation)
          .where(
            and(
              eq(appStockReservation.orgId, orgId),
              inArray(appStockReservation.bomLineId, lineIds),
            ),
          );
        for (const r of res) {
          if (!r.bomLineId) continue;
          if (r.status === 'active') {
            reservedByLine.set(r.bomLineId, (reservedByLine.get(r.bomLineId) ?? 0) + num(r.qty));
          } else if (r.status === 'consumed') {
            issuedByLine.set(r.bomLineId, (issuedByLine.get(r.bomLineId) ?? 0) + num(r.qty));
          }
        }
      }
    } catch {
      /* reservation table absent (pre-0021) */
    }

    for (const l of lines) {
      if (l.itemId && availabilityKnown) {
        const oh = onHandByItem.get(l.itemId) ?? 0;
        const itemReserved = reservedByItem.get(l.itemId) ?? 0;
        l.onHand = oh;
        l.available = oh - itemReserved;
      }
      l.reservedQty = reservedByLine.get(l.id) ?? 0;
      l.issuedQty = issuedByLine.get(l.id) ?? 0;
      const remaining = Math.max(0, l.qty - l.reservedQty - l.issuedQty);
      l.short = l.available != null ? Math.max(0, remaining - Math.max(0, l.available)) : 0;
    }

    // Actual material cost — build_consume movements issued to this project.
    let actualCost = 0;
    try {
      const [agg] = await db
        .select({
          v: sql<string>`COALESCE(SUM(ABS(${appStockMovement.qty}) * COALESCE(${appStockMovement.unitCost}, 0)), 0)`,
        })
        .from(appStockMovement)
        .where(
          and(
            eq(appStockMovement.orgId, orgId),
            eq(appStockMovement.refType, 'project'),
            eq(appStockMovement.refId, projectId),
            eq(appStockMovement.kind, 'build_consume'),
          ),
        );
      actualCost = num(agg?.v);
    } catch {
      /* movements absent */
    }

    return {
      versionId: version.id,
      versionLabel: `${version.kind} v${version.version} · r${version.revision}`,
      lines,
      plannedCost: lines.reduce((s, l) => s + l.lineCost, 0),
      actualCost,
      availabilityKnown,
      lineCount: lines.length,
    };
  } catch {
    // BOM tables / item_id column absent (migration 0019 not applied yet).
    return EMPTY;
  }
}

/** One row in the project materials ledger (build_consume movements). */
export interface MaterialsLedgerRow {
  id: string;
  itemCode: string | null;
  itemName: string | null;
  qty: number;
  unitCost: number;
  lineCost: number;
  note: string | null;
  createdAt: Date;
}

/** Returns all build_consume stock movements posted against a project, newest first. */
export async function getProjectMaterialsLedger(
  projectId: string,
  orgId: string,
): Promise<MaterialsLedgerRow[]> {
  try {
    const rows = await db
      .select({
        id: appStockMovement.id,
        itemCode: appItem.code,
        itemName: appItem.name,
        qty: appStockMovement.qty,
        unitCost: appStockMovement.unitCost,
        note: appStockMovement.note,
        createdAt: appStockMovement.createdAt,
      })
      .from(appStockMovement)
      .leftJoin(appItem, eq(appItem.id, appStockMovement.itemId))
      .where(
        and(
          eq(appStockMovement.orgId, orgId),
          eq(appStockMovement.refType, 'project'),
          eq(appStockMovement.refId, projectId),
          eq(appStockMovement.kind, 'build_consume'),
        ),
      )
      .orderBy(desc(appStockMovement.createdAt))
      .limit(200);

    return rows.map((r) => {
      const q = num(r.qty);
      const uc = num(r.unitCost);
      return {
        id: r.id,
        itemCode: r.itemCode ?? null,
        itemName: r.itemName ?? null,
        qty: Math.abs(q),
        unitCost: uc,
        lineCost: Math.abs(q) * uc,
        note: r.note ?? null,
        createdAt: r.createdAt,
      };
    });
  } catch {
    return [];
  }
}

/** Returns the latest EBOM version for a project, or null if none exists. */
export async function getProjectEbom(projectId: string, orgId: string): Promise<ProjectBom | null> {
  try {
    const [project] = await db
      .select({ id: appProject.id })
      .from(appProject)
      .where(and(eq(appProject.id, projectId), eq(appProject.orgId, orgId)))
      .limit(1);
    if (!project) return null;

    const [version] = await db
      .select({
        id: appBomVersion.id,
        version: appBomVersion.version,
        kind: appBomVersion.kind,
        revision: appBomVersion.revision,
      })
      .from(appBomVersion)
      .where(and(eq(appBomVersion.projectId, projectId), eq(appBomVersion.kind, 'EBOM')))
      .orderBy(desc(appBomVersion.revision), desc(appBomVersion.createdAt))
      .limit(1);
    if (!version) return null;

    const rows = await db
      .select({
        id: appBomLine.id,
        itemId: appBomLine.itemId,
        refDes: appBomLine.refDes,
        mpn: appBomLine.mpn,
        manufacturer: appBomLine.manufacturer,
        description: appBomLine.description,
        qty: appBomLine.qty,
        unitCost: appBomLine.unitCost,
        itemCode: appItem.code,
        itemName: appItem.name,
        uom: appItem.uom,
        defaultRate: appItem.defaultRate,
      })
      .from(appBomLine)
      .leftJoin(appItem, eq(appBomLine.itemId, appItem.id))
      .where(eq(appBomLine.versionId, version.id))
      .orderBy(asc(appBomLine.createdAt));

    const lines: BomLineView[] = rows.map((r) => {
      const qty = num(r.qty);
      const unitCost = r.unitCost != null ? num(r.unitCost) : num(r.defaultRate);
      return {
        id: r.id,
        itemId: r.itemId,
        itemCode: r.itemCode,
        itemName: r.itemName,
        uom: r.uom,
        refDes: r.refDes,
        mpn: r.mpn,
        manufacturer: r.manufacturer,
        description: r.description,
        qty,
        unitCost,
        lineCost: qty * unitCost,
        onHand: null,
        available: null,
        reservedQty: 0,
        issuedQty: 0,
        short: 0,
      };
    });

    return {
      versionId: version.id,
      versionLabel: `${version.kind} v${version.version} · r${version.revision}`,
      lines,
      plannedCost: lines.reduce((s, l) => s + l.lineCost, 0),
      actualCost: 0,
      availabilityKnown: false,
      lineCount: lines.length,
    };
  } catch {
    return null;
  }
}

/** Lightweight item option for the add-component typeahead. */
export interface BomItemOption {
  id: string;
  code: string;
  name: string;
  uom: string;
  defaultRate: number;
  mpn: string | null;
}

export async function listBomItemOptions(orgId: string): Promise<BomItemOption[]> {
  const rows = await db
    .select({
      id: appItem.id,
      code: appItem.code,
      name: appItem.name,
      uom: appItem.uom,
      defaultRate: appItem.defaultRate,
      mpnRefs: appItem.mpnRefs,
    })
    .from(appItem)
    .where(and(eq(appItem.orgId, orgId), eq(appItem.isActive, true)))
    .orderBy(asc(appItem.code));

  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    uom: r.uom,
    defaultRate: num(r.defaultRate),
    mpn: Array.isArray(r.mpnRefs) && r.mpnRefs[0] ? r.mpnRefs[0].mpn : null,
  }));
}
