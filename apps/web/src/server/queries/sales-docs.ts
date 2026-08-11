import 'server-only';
import { appCustomerPayment, appOrganization, appSalesDoc, appSalesDocLine } from '@/db/schema';
import { db } from '@/lib/db';
import {
  type SalesDocStatus,
  type SalesDocType,
  salesDocStatusSchema,
  salesDocTypeSchema,
} from '@/server/schemas/sales-doc';
import { type SQL, and, desc, eq, inArray, notInArray, sql } from 'drizzle-orm';

export type SalesDocRow = typeof appSalesDoc.$inferSelect;
export type SalesDocLineRow = typeof appSalesDocLine.$inferSelect;

export interface SalesDocWithLines extends SalesDocRow {
  lines: SalesDocLineRow[];
  /** Sum of all recorded customer payments for this doc (0 if none). */
  paidAmount: number;
}

export interface ListSalesDocsOptions {
  orgId: string;
  /** Doc type filter; widened to `string` so URL params can flow in unvalidated. */
  type?: SalesDocType | string;
  /** Status filter; widened to `string` for URL-param ergonomics — invalid values are dropped. */
  status?: SalesDocStatus | string;
  organizationId?: string;
  /** Free-text search over docNumber and the customerSnapshot.legalName JSONB key. */
  search?: string;
  /** 1-based page index (defaults to 1). */
  page?: number;
  /** Page size (defaults to 25). */
  pageSize?: number;
  /** Legacy alias — when present overrides pageSize and disables paging. */
  limit?: number;
}

export interface ListSalesDocsResult {
  rows: SalesDocRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Narrow an unvalidated string into the SalesDocStatus enum, or `undefined`. */
function narrowStatus(value: unknown): SalesDocStatus | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined;
  const parsed = salesDocStatusSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** Narrow an unvalidated string into the SalesDocType enum, or `undefined`. */
function narrowType(value: unknown): SalesDocType | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined;
  const parsed = salesDocTypeSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

// ---------------------------------------------------------------------------
// listSalesDocs — scoped to org, newest first; paginated envelope.
// ---------------------------------------------------------------------------
export async function listSalesDocs(opts: ListSalesDocsOptions): Promise<ListSalesDocsResult> {
  const { orgId, type, status, organizationId, search, page = 1, pageSize = 25, limit } = opts;

  const narrowedType = narrowType(type);
  const narrowedStatus = narrowStatus(status);

  const conditions: SQL[] = [eq(appSalesDoc.orgId, orgId)];
  if (narrowedType !== undefined) {
    conditions.push(eq(appSalesDoc.type, narrowedType));
  }
  if (narrowedStatus !== undefined) {
    conditions.push(eq(appSalesDoc.status, narrowedStatus));
  }
  if (organizationId !== undefined) {
    conditions.push(eq(appSalesDoc.organizationId, organizationId));
  }
  if (typeof search === 'string' && search.trim().length > 0) {
    const term = `%${search.trim()}%`;
    conditions.push(
      sql`(${appSalesDoc.docNumber} ILIKE ${term} OR ${appSalesDoc.customerSnapshot}->>'legalName' ILIKE ${term})`,
    );
  }

  const whereClause = and(...conditions);

  const effectivePageSize = limit ?? pageSize;
  const safePage = Math.max(1, Math.floor(page));
  const offset = (safePage - 1) * effectivePageSize;

  const countRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(appSalesDoc)
    .where(whereClause);

  const total = Number(countRows[0]?.count ?? 0);

  const rows = await db
    .select()
    .from(appSalesDoc)
    .where(whereClause)
    .orderBy(desc(appSalesDoc.createdAt))
    .limit(effectivePageSize)
    .offset(limit !== undefined ? 0 : offset);

  const totalPages = Math.max(1, Math.ceil(total / effectivePageSize));

  return {
    rows,
    total,
    page: safePage,
    pageSize: effectivePageSize,
    totalPages,
  };
}

// ---------------------------------------------------------------------------
// getSalesDoc — header only; returns null when not found or wrong org
// ---------------------------------------------------------------------------
export async function getSalesDoc(id: string, orgId: string): Promise<SalesDocRow | null> {
  const rows = await db
    .select()
    .from(appSalesDoc)
    .where(and(eq(appSalesDoc.id, id), eq(appSalesDoc.orgId, orgId)))
    .limit(1);

  return rows[0] ?? null;
}

// ---------------------------------------------------------------------------
// getSalesDocLines — line items ordered by position
// ---------------------------------------------------------------------------
export async function getSalesDocLines(docId: string): Promise<SalesDocLineRow[]> {
  return db
    .select()
    .from(appSalesDocLine)
    .where(eq(appSalesDocLine.docId, docId))
    .orderBy(appSalesDocLine.position);
}

// ---------------------------------------------------------------------------
// getSalesDocWithLines — header + lines + paidAmount
// ---------------------------------------------------------------------------
export async function getSalesDocWithLines(
  id: string,
  orgId: string,
): Promise<SalesDocWithLines | null> {
  const [header, lines, paidAmount] = await Promise.all([
    getSalesDoc(id, orgId),
    getSalesDocLines(id),
    getPaidAmount(id, orgId),
  ]);

  if (!header) return null;

  return { ...header, lines, paidAmount };
}

// ---------------------------------------------------------------------------
// getPaidAmount — sum of payments for a single doc
// ---------------------------------------------------------------------------
export async function getPaidAmount(docId: string, orgId: string): Promise<number> {
  // Join through app_sales_doc to ensure orgId scoping
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)` })
    .from(appCustomerPayment)
    .innerJoin(appSalesDoc, eq(appCustomerPayment.salesDocId, appSalesDoc.id))
    .where(and(eq(appCustomerPayment.salesDocId, docId), eq(appSalesDoc.orgId, orgId)));
  return Number(rows[0]?.total ?? 0);
}

// ---------------------------------------------------------------------------
// Receivables — money in from customers
// ---------------------------------------------------------------------------

/** A single payment received from a customer. */
export interface CustomerReceiptRow {
  id: string;
  paymentDate: Date;
  amount: string;
  paymentMethod: string | null;
  customerName: string | null;
  docNumber: string | null;
  notes: string | null;
}

/** A sales document still awaiting (full) payment. */
export interface ReceivableDueRow {
  id: string;
  docNumber: string;
  type: string;
  customerName: string;
  docDate: Date;
  status: string;
  total: string;
  paid: string;
  due: number;
}

/** Customer payments received, newest first. */
export async function listCustomerReceipts(
  orgId: string,
  limit = 100,
): Promise<CustomerReceiptRow[]> {
  const rows = await db
    .select({
      id: appCustomerPayment.id,
      paymentDate: appCustomerPayment.paymentDate,
      amount: appCustomerPayment.amount,
      paymentMethod: appCustomerPayment.paymentMethod,
      customerName: appOrganization.legalName,
      docNumber: appSalesDoc.docNumber,
      notes: appCustomerPayment.notes,
    })
    .from(appCustomerPayment)
    .leftJoin(appOrganization, eq(appCustomerPayment.organizationId, appOrganization.id))
    .leftJoin(appSalesDoc, eq(appCustomerPayment.salesDocId, appSalesDoc.id))
    .where(eq(appCustomerPayment.orgId, orgId))
    .orderBy(desc(appCustomerPayment.paymentDate))
    .limit(limit);

  return rows as CustomerReceiptRow[];
}

/**
 * Sales documents (proformas + tax invoices) with an outstanding balance.
 * `due = total − sum(payments)`; only rows where due > 0 are returned.
 */
export async function listReceivablesDue(orgId: string): Promise<ReceivableDueRow[]> {
  const paidExpr = sql<string>`coalesce((select sum(${appCustomerPayment.amount}) from ${appCustomerPayment} where ${appCustomerPayment.salesDocId} = ${appSalesDoc.id}), 0)`;

  const rows = await db
    .select({
      id: appSalesDoc.id,
      docNumber: appSalesDoc.docNumber,
      type: appSalesDoc.type,
      customerName: sql<string>`coalesce(${appSalesDoc.customerSnapshot}->>'legalName', '—')`,
      docDate: appSalesDoc.docDate,
      status: appSalesDoc.status,
      total: appSalesDoc.total,
      paid: paidExpr,
    })
    .from(appSalesDoc)
    .where(
      and(
        eq(appSalesDoc.orgId, orgId),
        inArray(appSalesDoc.type, ['proforma', 'tax_invoice']),
        // Not yet a live receivable / no longer collectible.
        notInArray(appSalesDoc.status, ['draft', 'cancelled', 'rejected', 'expired']),
      ),
    )
    .orderBy(desc(appSalesDoc.docDate));

  return rows
    .map((r) => ({ ...r, due: Number(r.total) - Number(r.paid) }))
    .filter((r) => r.due > 0.005);
}

// ---------------------------------------------------------------------------
// getPaidAmounts — batch: one grouped query for multiple docs
// ---------------------------------------------------------------------------
export async function getPaidAmounts(
  docIds: string[],
  orgId: string,
): Promise<Map<string, number>> {
  if (docIds.length === 0) return new Map();

  const rows = await db
    .select({
      salesDocId: appCustomerPayment.salesDocId,
      total: sql<string>`coalesce(sum(${appCustomerPayment.amount}), 0)`,
    })
    .from(appCustomerPayment)
    .innerJoin(appSalesDoc, eq(appCustomerPayment.salesDocId, appSalesDoc.id))
    .where(and(inArray(appCustomerPayment.salesDocId, docIds), eq(appSalesDoc.orgId, orgId)))
    .groupBy(appCustomerPayment.salesDocId);

  const map = new Map<string, number>();
  for (const row of rows) {
    if (row.salesDocId) {
      map.set(row.salesDocId, Number(row.total));
    }
  }
  return map;
}
