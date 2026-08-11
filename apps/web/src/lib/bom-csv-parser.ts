// apps/web/src/lib/bom-csv-parser.ts

export interface ParsedBomRow {
  refDes: string | null;
  mpn: string | null;
  manufacturer: string | null;
  qty: number;
  description: string | null;
}

// Common column name aliases from KiCad, Altium, Eagle, generic exports.
const COL_ALIASES = {
  refDes: ['reference', 'ref', 'designator', 'refdes', 'ref des', 'references'],
  mpn: [
    'mpn',
    'part number',
    'pn',
    'manufacturerpn',
    'manufacturer part number',
    'part#',
    'part no',
    'mfr pn',
    'mfrpn',
  ],
  manufacturer: ['manufacturer', 'mfr', 'mfg', 'maker'],
  qty: ['quantity', 'qty', 'count', 'pieces', 'amount'],
  description: ['description', 'comment', 'value', 'part name', 'part value'],
} satisfies Record<string, string[]>;

function findCol(headers: string[], field: keyof typeof COL_ALIASES): number {
  const aliases = COL_ALIASES[field];
  return headers.findIndex((h) => aliases.includes(h.toLowerCase().trim()));
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i] ?? '';
    if (ch === '"') {
      if (inQuote && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuote = !inQuote;
      }
    } else if (ch === ',' && !inQuote) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export function parseBomCsv(text: string): { rows: ParsedBomRow[]; warnings: string[] } {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(Boolean);
  if (lines.length < 2)
    return { rows: [], warnings: ['CSV has fewer than 2 lines — no data rows found.'] };

  const headers = parseCsvLine(lines[0] ?? '');
  const warnings: string[] = [];

  const colRefDes = findCol(headers, 'refDes');
  const colMpn = findCol(headers, 'mpn');
  const colMfr = findCol(headers, 'manufacturer');
  const colQty = findCol(headers, 'qty');
  const colDesc = findCol(headers, 'description');

  if (colQty === -1) warnings.push('No Qty column found — defaulting all quantities to 1.');
  if (colMpn === -1) warnings.push('No MPN column found — MPN matching will be skipped.');

  const raw: ParsedBomRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i] ?? '');
    const rawQty = colQty !== -1 ? Number.parseFloat(cells[colQty] ?? '') : Number.NaN;
    raw.push({
      refDes: colRefDes !== -1 ? cells[colRefDes] || null : null,
      mpn: colMpn !== -1 ? cells[colMpn] || null : null,
      manufacturer: colMfr !== -1 ? cells[colMfr] || null : null,
      qty: Number.isNaN(rawQty) || rawQty <= 0 ? 1 : rawQty,
      description: colDesc !== -1 ? cells[colDesc] || null : null,
    });
  }

  // Drop completely empty rows
  const rows = raw.filter((r) => r.mpn || r.refDes || r.description);
  const skipped = raw.length - rows.length;
  if (skipped > 0) warnings.push(`Skipped ${skipped} blank row(s).`);

  return { rows, warnings };
}
