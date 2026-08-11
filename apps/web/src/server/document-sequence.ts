import 'server-only';

import { db } from '@/db';
import { sql } from 'drizzle-orm';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SalesDocType =
  | 'quotation'
  | 'proforma'
  | 'tax_invoice'
  | 'credit_note'
  | 'debit_note'
  | 'purchase_order'
  | 'delivery_challan'
  | 'receipt'
  | 'export_invoice';

export interface AllocateArgs {
  orgId: string;
  docType: SalesDocType;
  /** ISO date or undefined; defaults to today (Asia/Kolkata) */
  on?: Date;
  /**
   * Customer name — for client-scoped doc types (quotation/proforma/
   * tax_invoice/credit_note/debit_note) this derives the 2-letter client code
   * that is BOTH the sequence key and the INITIALS segment of the number.
   * Ignored for other doc types.
   */
  clientName?: string;
}

export interface AllocateResult {
  docNumber: string; // client-scoped: "RC/UB/26/Jun/001"; else: "PO/2026-27/0001"
  prefix: string;
  fy: string; // "2026-27"
  seq: number; // 1
  padding: number;
}

// ---------------------------------------------------------------------------
// Constants — prefix mapping (sourced from /config/company.json documentSeries)
// ---------------------------------------------------------------------------

const DOC_TYPE_PREFIX: Record<SalesDocType, string> = {
  quotation: 'QT',
  proforma: 'PI',
  tax_invoice: 'RC',
  credit_note: 'CN',
  debit_note: 'DN',
  purchase_order: 'PO',
  delivery_challan: 'DC',
  receipt: 'RCT',
  export_invoice: 'EX',
};

const DEFAULT_PADDING = 4;

/** Sequence padding for client-scoped numbers (the "001" segment). */
const CLIENT_SCOPED_PADDING = 3;

/**
 * Sentinel client-code for NON client-scoped rows (a primary key cannot hold
 * NULLs). Client-scoped rows key on the 2-letter client code (the initials that
 * appear in the number) so that documents sharing initials stay in one unique,
 * consecutive series — two different customers that both reduce to "AK" share
 * the AK counter rather than each minting a colliding "…/AK/…/001".
 */
const NON_SCOPED_CLIENT_CODE = '';

/** Doc types that use the per-client-per-month number format `PREFIX/INITIALS/FY2/MON/SEQ`. */
const CLIENT_SCOPED_TYPES: ReadonlySet<SalesDocType> = new Set([
  'quotation',
  'proforma',
  'tax_invoice',
  'credit_note',
  'debit_note',
]);

const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** Lock acquisition timeout in milliseconds. */
const LOCK_TIMEOUT_MS = 5_000;

// ---------------------------------------------------------------------------
// Custom error
// ---------------------------------------------------------------------------

export class DocumentSequenceError extends Error {
  public readonly orgId: string;
  public readonly docType: SalesDocType;
  public readonly fy: string;

  constructor(orgId: string, docType: SalesDocType, fy: string, cause?: unknown) {
    super(
      `Failed to acquire sequence lock for org=${orgId} docType=${docType} fy=${fy} within ${LOCK_TIMEOUT_MS}ms`,
    );
    this.name = 'DocumentSequenceError';
    this.orgId = orgId;
    this.docType = docType;
    this.fy = fy;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

// ---------------------------------------------------------------------------
// Pure helpers — exported for unit tests (no DB dependency)
// ---------------------------------------------------------------------------

/**
 * Compute the Indian fiscal year string ("YYYY-YY") for a given date.
 * Indian FY starts on 1 April.
 *
 * Examples:
 *   2026-04-01 → "2026-27"
 *   2026-03-31 → "2025-26"
 *   2027-04-01 → "2027-28"
 */
export function currentFy(date: Date): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // getMonth() is 0-indexed
  const startYear = month >= 4 ? year : year - 1;
  const endYearShort = (startYear + 1).toString().slice(2);
  return `${startYear}-${endYearShort}`;
}

/**
 * Format a document number.
 *
 * @param prefix  - e.g. "RC"
 * @param fy      - e.g. "2026-27"
 * @param seq     - positive integer, e.g. 1
 * @param padding - zero-pad width, e.g. 4
 * @returns       - e.g. "RC/2026-27/0001"
 */
export function formatDocNumber(prefix: string, fy: string, seq: number, padding: number): string {
  const padded = seq.toString().padStart(padding, '0');
  return `${prefix}/${fy}/${padded}`;
}

/** 2-digit fiscal-year start year for a date, e.g. 2026-04 → "26", 2027-02 → "26". */
export function fyShort(date: Date): string {
  const month = date.getMonth() + 1;
  const startYear = month >= 4 ? date.getFullYear() : date.getFullYear() - 1;
  return String(startYear).slice(-2);
}

/** 3-letter month abbreviation for a date, e.g. June → "Jun". */
export function monthAbbr(date: Date): string {
  return MONTH_ABBR[date.getMonth()] ?? 'Jan';
}

/**
 * Derive the 2-letter client initials from a customer name.
 *   "Unique Builders"  → "UB"
 *   "Acme"             → "AC"
 *   "3M India"         → "MI"   (non-letters stripped)
 * Always returns exactly 2 uppercase letters (padded with 'X' when needed) so
 * the full number stays within the CGST 16-char limit.
 */
export function deriveClientInitials(name: string): string {
  const words = (name ?? '')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  let initials = '';
  if (words.length === 1) initials = (words[0] ?? '').slice(0, 2);
  else if (words.length >= 2) initials = `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}`;
  return `${initials}XX`.slice(0, 2);
}

/**
 * Format a client-scoped document number.
 * @returns e.g. "RC/UB/26/Jun/001"
 */
export function formatClientScopedNumber(
  prefix: string,
  initials: string,
  fy2: string,
  mon: string,
  seq: number,
  padding: number,
): string {
  return `${prefix}/${initials}/${fy2}/${mon}/${seq.toString().padStart(padding, '0')}`;
}

// ---------------------------------------------------------------------------
// Internal utility
// ---------------------------------------------------------------------------

/** Return today's date expressed in Asia/Kolkata wall-clock time. */
function todayInKolkata(): Date {
  const now = new Date();
  // Kolkata is UTC+5:30; shift the UTC epoch so year/month/day
  // reflect the IST wall-clock, then construct a plain Date.
  const kolkataOffsetMs = 5.5 * 60 * 60 * 1000;
  return new Date(now.getTime() + kolkataOffsetMs);
}

// ---------------------------------------------------------------------------
// Core allocation — single pessimistic-lock transaction
// ---------------------------------------------------------------------------

/**
 * Atomically allocate the next document number for `(orgId, docType, fy)`.
 *
 * Algorithm
 * ---------
 * 1. Begin transaction; set `lock_timeout` so we never wait indefinitely.
 * 2. `SELECT … FOR UPDATE` on the sequence row — blocks concurrent callers
 *    until we COMMIT.
 * 3. If no row exists → INSERT with `next_seq = 2` (seq 1 is returned now).
 * 4. If row exists → UPDATE `next_seq = next_seq + 1`; return old value.
 * 5. COMMIT; return formatted document number.
 *
 * Throws `DocumentSequenceError` on any failure (lock timeout → Postgres
 * error 55P03, or any other DB error).
 */
export async function allocateDocumentNumber(args: AllocateArgs): Promise<AllocateResult> {
  const { orgId, docType } = args;
  const date = args.on ?? todayInKolkata();
  const fy = currentFy(date);
  const prefix = DOC_TYPE_PREFIX[docType];

  // Client-scoped types reset the sequence per (client-code, calendar month)
  // and use the PREFIX/INITIALS/FY2/MON/SEQ format. The client code IS the
  // initials shown in the number, so keying on it keeps the visible series
  // unique even when two customers reduce to the same initials. Other types
  // keep the legacy PREFIX/FY/SEQ format with the sentinel client code.
  const clientScoped = CLIENT_SCOPED_TYPES.has(docType);
  const clientCode = clientScoped
    ? deriveClientInitials(args.clientName ?? '')
    : NON_SCOPED_CLIENT_CODE;
  const periodMonth = clientScoped ? date.getMonth() + 1 : 0; // 1-12, or 0 for non-scoped
  const padding = clientScoped ? CLIENT_SCOPED_PADDING : DEFAULT_PADDING;

  try {
    return await db.transaction(async (tx) => {
      // Cap how long we wait for a row lock.  Postgres raises error code
      // 55P03 (lock_not_available) if the timeout fires.
      await tx.execute(sql`SET LOCAL lock_timeout = ${sql.raw(`'${LOCK_TIMEOUT_MS}ms'`)}`);

      // Pessimistic row-level lock on the (org, type, fy, client_code, month) row.
      const result = await tx.execute<{ next_seq: number }>(sql`
        SELECT next_seq
        FROM   app_document_sequence
        WHERE  org_id       = ${orgId}
          AND  doc_type     = ${docType}
          AND  fy           = ${fy}
          AND  client_code  = ${clientCode}
          AND  period_month = ${periodMonth}
        FOR UPDATE
      `);

      let allocatedSeq: number;

      if (result.rows.length === 0) {
        // First document of this key — insert seed row (allocate 1, store next=2).
        allocatedSeq = 1;
        await tx.execute(sql`
          INSERT INTO app_document_sequence
            (org_id, doc_type, fy, client_code, period_month, prefix, next_seq, padding, updated_at)
          VALUES
            (${orgId}, ${docType}, ${fy}, ${clientCode}, ${periodMonth}, ${prefix}, 2, ${padding}, NOW())
        `);
      } else {
        // biome-ignore lint/style/noNonNullAssertion: inside length > 0 branch
        const lockedRow = result.rows[0]!;
        allocatedSeq = Number(lockedRow.next_seq);
        await tx.execute(sql`
          UPDATE app_document_sequence
          SET    next_seq   = next_seq + 1,
                 updated_at = NOW()
          WHERE  org_id       = ${orgId}
            AND  doc_type     = ${docType}
            AND  fy           = ${fy}
            AND  client_code  = ${clientCode}
            AND  period_month = ${periodMonth}
        `);
      }

      const docNumber = clientScoped
        ? formatClientScopedNumber(
            prefix,
            clientCode,
            fyShort(date),
            monthAbbr(date),
            allocatedSeq,
            padding,
          )
        : formatDocNumber(prefix, fy, allocatedSeq, padding);

      return { docNumber, prefix, fy, seq: allocatedSeq, padding };
    });
  } catch (error) {
    // Re-throw as DocumentSequenceError so callers have a typed handle.
    // Preserves the original cause (lock_not_available, network error, etc.).
    throw new DocumentSequenceError(orgId, docType, fy, error);
  }
}
