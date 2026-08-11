import 'server-only';
import { appItem, appStockCount, appStockCountLine, appWarehouse, users } from '@/db/schema';
import { db } from '@/lib/db';
import { and, asc, desc, eq, sql } from 'drizzle-orm';

export type StockCountRow = {
  id: string;
  status: string;
  locationName: string;
  locationCode: string;
  lineCount: number;
  countedByName: string | null;
  countedAt: Date | null;
  createdAt: Date;
};

/** Cycle-count history for an org, newest first. Best-effort (pre-0018 → []). */
export async function listStockCounts(orgId: string): Promise<StockCountRow[]> {
  try {
    const rows = await db
      .select({
        id: appStockCount.id,
        status: appStockCount.status,
        locationName: appWarehouse.name,
        locationCode: appWarehouse.code,
        countedByName: users.name,
        countedAt: appStockCount.countedAt,
        createdAt: appStockCount.createdAt,
        lineCount: sql<number>`(SELECT COUNT(*)::int FROM ${appStockCountLine} WHERE ${appStockCountLine.countId} = ${appStockCount.id})`,
      })
      .from(appStockCount)
      .leftJoin(appWarehouse, eq(appWarehouse.id, appStockCount.locationId))
      .leftJoin(users, eq(users.id, appStockCount.countedBy))
      .where(eq(appStockCount.orgId, orgId))
      .orderBy(desc(appStockCount.createdAt));

    return rows.map((r) => ({
      id: r.id,
      status: r.status,
      locationName: r.locationName ?? '—',
      locationCode: r.locationCode ?? '',
      lineCount: Number(r.lineCount ?? 0),
      countedByName: r.countedByName ?? null,
      countedAt: r.countedAt,
      createdAt: r.createdAt,
    }));
  } catch {
    return [];
  }
}

export type StockCountLineRow = {
  id: string;
  itemId: string;
  code: string;
  name: string;
  systemQty: number;
  countedQty: number | null;
  variance: number | null;
};

export type StockCountDetail = {
  id: string;
  status: string;
  note: string | null;
  locationId: string;
  locationName: string;
  locationCode: string;
  countedAt: Date | null;
  createdAt: Date;
  lines: StockCountLineRow[];
};

export async function getStockCountDetail(
  countId: string,
  orgId: string,
): Promise<StockCountDetail | null> {
  const [header] = await db
    .select({
      id: appStockCount.id,
      status: appStockCount.status,
      note: appStockCount.note,
      locationId: appStockCount.locationId,
      locationName: appWarehouse.name,
      locationCode: appWarehouse.code,
      countedAt: appStockCount.countedAt,
      createdAt: appStockCount.createdAt,
    })
    .from(appStockCount)
    .leftJoin(appWarehouse, eq(appWarehouse.id, appStockCount.locationId))
    .where(and(eq(appStockCount.id, countId), eq(appStockCount.orgId, orgId)))
    .limit(1);

  if (!header) return null;

  const lines = await db
    .select({
      id: appStockCountLine.id,
      itemId: appStockCountLine.itemId,
      code: appItem.code,
      name: appItem.name,
      systemQty: appStockCountLine.systemQty,
      countedQty: appStockCountLine.countedQty,
      variance: appStockCountLine.variance,
    })
    .from(appStockCountLine)
    .innerJoin(appItem, eq(appItem.id, appStockCountLine.itemId))
    .where(eq(appStockCountLine.countId, countId))
    .orderBy(asc(appItem.code));

  return {
    id: header.id,
    status: header.status,
    note: header.note,
    locationId: header.locationId,
    locationName: header.locationName ?? '—',
    locationCode: header.locationCode ?? '',
    countedAt: header.countedAt,
    createdAt: header.createdAt,
    lines: lines.map((l) => ({
      id: l.id,
      itemId: l.itemId,
      code: l.code,
      name: l.name,
      systemQty: Number(l.systemQty),
      countedQty: l.countedQty != null ? Number(l.countedQty) : null,
      variance: l.variance != null ? Number(l.variance) : null,
    })),
  };
}
