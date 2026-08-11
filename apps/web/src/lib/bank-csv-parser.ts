export type ParsedStatementLine = {
  txnDate: Date;
  description: string;
  /** Cheque / reference number (Kotak "Chq /Ref No."); null when absent. */
  reference: string | null;
  debitAmount: number;
  creditAmount: number;
  balance: number;
  position: number;
};

export type ParseResult =
  | {
      ok: true;
      lines: ParsedStatementLine[];
      openingBalance: number;
      closingBalance: number;
    }
  | { ok: false; error: string };

const HEADER_KEYS = ['date', 'description'] as const;

function splitCsvRow(row: string): string[] {
  const out: string[] = [];
  let buf = '';
  let inQuotes = false;
  for (let i = 0; i < row.length; i += 1) {
    const ch = row[i];
    if (ch === '"') {
      if (inQuotes && row[i + 1] === '"') {
        buf += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === ',' && !inQuotes) {
      out.push(buf);
      buf = '';
      continue;
    }
    buf += ch;
  }
  out.push(buf);
  return out.map((c) => c.trim());
}

function isHeaderRow(cells: string[]): boolean {
  const lower = cells.map((c) => c.toLowerCase());
  return HEADER_KEYS.every((key) => lower.some((c) => c.includes(key)));
}

function parseAmount(raw: string | undefined): number {
  if (raw === undefined || raw === null) return 0;
  // Strips Indian/Western thousands separators ("1,50,000.00" and "150,000.00").
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned === '' || cleaned === '-') return 0;
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/** Parse a date-only value ("DD-MM-YYYY" or "DD/MM/YYYY", time suffix ignored). */
function parseDate(raw: string | undefined): Date | null {
  const trimmed = (raw ?? '').trim();
  if (trimmed === '') return null;
  const parts = trimmed.split(/[-/]/);
  if (parts.length !== 3) return null;
  const [dd = '', mm = '', yyyy = ''] = parts;
  const day = Number.parseInt(dd, 10);
  const month = Number.parseInt(mm, 10);
  // The year field may carry a trailing time ("2026 17:53:55"); parseInt stops at the space.
  const year = Number.parseInt(yyyy, 10);
  if (
    !Number.isFinite(day) ||
    !Number.isFinite(month) ||
    !Number.isFinite(year) ||
    day < 1 ||
    day > 31 ||
    month < 1 ||
    month > 12 ||
    year < 1900
  ) {
    return null;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return d;
}

/**
 * Parse a full instant ("DD-MM-YYYY HH:MM:SS") to epoch ms for ordering only.
 * Falls back to the date at UTC midnight when no time component is present.
 */
function parseInstant(raw: string | undefined): number | null {
  const m = (raw ?? '')
    .trim()
    .match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  const [, dd, mm, yyyy, hh = '0', mi = '0', ss = '0'] = m;
  const ms = Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss));
  return Number.isFinite(ms) ? ms : null;
}

type ColumnMap = {
  dateIdx: number;
  /** Column carrying the full transaction timestamp, for ordering (may equal dateIdx). */
  instantIdx: number;
  descIdx: number;
  refIdx: number; // cheque/reference number column, -1 if absent
  balanceIdx: number;
  balanceDrCrIdx: number; // -1 if absent
  // Single-amount layout (Kotak Account Statement): one Amount column + a Dr/Cr flag.
  amountIdx: number; // -1 if dual layout
  amountDrCrIdx: number; // -1 if dual layout
  // Dual layout: separate Debit and Credit columns.
  debitIdx: number; // -1 if single layout
  creditIdx: number; // -1 if single layout
};

const isDrCrHeader = (c: string): boolean =>
  /^(dr\s*\/\s*cr|cr\s*\/\s*dr|dr\/cr|drcr|type|transaction type)$/.test(c);

/** Map header cells to column roles, tolerating both Kotak CSV variants + column reordering. */
function mapColumns(header: string[]): ColumnMap | { error: string } {
  const lower = header.map((c) => c.toLowerCase().trim());
  const find = (re: RegExp): number => lower.findIndex((c) => re.test(c));

  const valueDateIdx = find(/value\s*date/);
  const txnDateIdx = find(/transaction\s*date|txn\s*date|posting\s*date/);
  const plainDateIdx = lower.findIndex((c) => /(^|\W)date(\W|$)/.test(c));
  // Value date is Kotak's recommended reconciliation date; fall back to txn/plain date.
  const dateIdx = valueDateIdx >= 0 ? valueDateIdx : txnDateIdx >= 0 ? txnDateIdx : plainDateIdx;
  const instantIdx = txnDateIdx >= 0 ? txnDateIdx : dateIdx;

  const descIdx = find(/description|narration|particulars|remarks/);
  const refIdx = find(/chq|cheque|ref/);
  const balanceIdx = find(/balance/);

  if (dateIdx < 0 || descIdx < 0 || balanceIdx < 0) {
    return { error: 'Could not locate date / description / balance columns' };
  }

  // The Dr/Cr flag that qualifies the balance is the first such column after Balance.
  const balanceDrCrIdx = lower.findIndex((c, i) => i > balanceIdx && isDrCrHeader(c));

  const amountIdx = lower.findIndex((c) => /amount/.test(c) && !/balance/.test(c));
  if (amountIdx >= 0) {
    // The Dr/Cr flag qualifying the amount is the first such column after Amount.
    const amountDrCrIdx = lower.findIndex((c, i) => i > amountIdx && isDrCrHeader(c));
    if (amountDrCrIdx < 0 || amountDrCrIdx === balanceDrCrIdx) {
      return { error: 'Amount column is missing its Dr/Cr indicator' };
    }
    return {
      dateIdx,
      instantIdx,
      descIdx,
      refIdx,
      balanceIdx,
      balanceDrCrIdx,
      amountIdx,
      amountDrCrIdx,
      debitIdx: -1,
      creditIdx: -1,
    };
  }

  const debitIdx = find(/debit|withdrawal|dr\s*amount/);
  const creditIdx = find(/credit|deposit|cr\s*amount/);
  if (debitIdx < 0 || creditIdx < 0) {
    return { error: 'Could not locate amount columns (need Amount+Dr/Cr or Debit+Credit)' };
  }
  return {
    dateIdx,
    instantIdx,
    descIdx,
    refIdx,
    balanceIdx,
    balanceDrCrIdx,
    amountIdx: -1,
    amountDrCrIdx: -1,
    debitIdx,
    creditIdx,
  };
}

const isDebitFlag = (flag: string | undefined): boolean =>
  (flag ?? '').trim().toUpperCase().startsWith('D');

export function parseKotakCsv(csvText: string): ParseResult {
  const rawLines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (rawLines.length === 0) {
    return { ok: false, error: 'No data rows found' };
  }

  const headerIndex = rawLines.findIndex((line) => isHeaderRow(splitCsvRow(line)));
  if (headerIndex === -1) {
    return { ok: false, error: 'Header row not found' };
  }

  const cols = mapColumns(splitCsvRow(rawLines[headerIndex] ?? ''));
  if ('error' in cols) {
    return { ok: false, error: cols.error };
  }
  const minCells = Math.max(cols.dateIdx, cols.descIdx, cols.balanceIdx, cols.amountIdx) + 1;

  const dataRows = rawLines.slice(headerIndex + 1);
  const lines: (ParsedStatementLine & { instant: number })[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const cells = splitCsvRow(dataRows[i] ?? '');
    if (cells.every((c) => c === '')) continue;
    // Trailing summary / notes rows ("Closing Balance …", disclaimers) are shorter than a real
    // transaction row — they can't reach the balance column, so skip rather than error on them.
    if (cells.length < minCells) continue;

    const txnDate = parseDate(cells[cols.dateIdx]);
    if (!txnDate) {
      return { ok: false, error: `Invalid date in row ${i + 1}: ${cells[cols.dateIdx] ?? ''}` };
    }

    let debitAmount: number;
    let creditAmount: number;
    if (cols.amountIdx >= 0) {
      const amount = parseAmount(cells[cols.amountIdx]);
      if (isDebitFlag(cells[cols.amountDrCrIdx])) {
        debitAmount = amount;
        creditAmount = 0;
      } else {
        creditAmount = amount;
        debitAmount = 0;
      }
    } else {
      debitAmount = parseAmount(cells[cols.debitIdx]);
      creditAmount = parseAmount(cells[cols.creditIdx]);
    }

    let balance = parseAmount(cells[cols.balanceIdx]);
    if (cols.balanceDrCrIdx >= 0 && isDebitFlag(cells[cols.balanceDrCrIdx])) {
      balance = -balance; // overdrawn / debit balance
    }

    const instant = parseInstant(cells[cols.instantIdx]) ?? txnDate.getTime();
    const rawRef = cols.refIdx >= 0 ? (cells[cols.refIdx] ?? '').trim() : '';

    lines.push({
      txnDate,
      description: cells[cols.descIdx] ?? '',
      reference: rawRef === '' ? null : rawRef,
      debitAmount,
      creditAmount,
      balance,
      position: lines.length + 1,
      instant,
    });
  }

  if (lines.length === 0) {
    return { ok: false, error: 'No data rows found' };
  }

  // Source order is preserved (auditable against the upload). A statement is monotonic in time,
  // so identify the chronological endpoints by the finest timestamp available — the export may be
  // newest-first (Kotak) or oldest-first — and derive opening/closing from those, not row order.
  let oldest = lines[0] as ParsedStatementLine & { instant: number };
  let newest = oldest;
  for (const line of lines) {
    if (line.instant < oldest.instant) oldest = line;
    if (line.instant >= newest.instant) newest = line;
  }
  const openingBalance = oldest.balance - oldest.creditAmount + oldest.debitAmount;
  const closingBalance = newest.balance;

  return {
    ok: true,
    lines: lines.map(({ instant: _instant, ...line }) => line),
    openingBalance,
    closingBalance,
  };
}
