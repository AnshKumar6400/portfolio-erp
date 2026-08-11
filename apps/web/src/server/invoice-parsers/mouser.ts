import type { ParsedInvoice, ParsedLine } from './types';

/**
 * Parse a Mouser Electronics invoice.
 *
 * Signature: "Federal ID# 61-1520598" and "mouser.in" or "mouser"
 *
 * Line format (all on one logical line after mergePages):
 *   <n> <mouserPart> MFG Part No: <mfgPart> <manufacturer> <desc> IN HS:<hsn> ECCN:<eccn> COO:<coo> <qtyOrd> <qtyShip> <qtyPend> <unitPrice> <extPrice>
 *
 * Footer:
 *   <merchandise> <handling> <freight> <tax> <tariff> Paid by credit card INR <grandTotal>
 */

/** Strip thousands separators and parse a number. */
function parseNum(s: string): number {
  return Number.parseFloat(s.replace(/,/g, ''));
}

/** Convert Mouser date "01-MAY-25" or "01-MAY-2025" to ISO. */
function parseMouserDate(raw: string): string {
  const months: Record<string, string> = {
    JAN: '01',
    FEB: '02',
    MAR: '03',
    APR: '04',
    MAY: '05',
    JUN: '06',
    JUL: '07',
    AUG: '08',
    SEP: '09',
    OCT: '10',
    NOV: '11',
    DEC: '12',
  };
  const m = raw.match(/^(\d{1,2})-([A-Z]{3})-(\d{2,4})$/i);
  if (!m) return raw;
  const day = (m[1] ?? '01').padStart(2, '0');
  const mon = months[(m[2] ?? '').toUpperCase()] ?? '01';
  const rawYr = m[3] ?? '00';
  const yr = rawYr.length === 2 ? `20${rawYr}` : rawYr;
  return `${yr}-${mon}-${day}`;
}

export function parse(text: string): ParsedInvoice {
  // --- Invoice header fields ---
  const invoiceNoMatch = text.match(/Invoice No\.\s+(\S+)/);
  const invoiceNo = invoiceNoMatch?.[1] ?? '';

  const invoiceDateMatch = text.match(/Invoice Date\s+(\d{2}-[A-Z]{3}-\d{2,4})/i);
  const invoiceDate = invoiceDateMatch?.[1] ? parseMouserDate(invoiceDateMatch[1]) : '';

  // --- Line items ---
  // Pattern: line number, mouser part, "MFG Part No:", mfgPart, rest of desc up to " IN HS:",
  // then HS code, ECCN, COO, qty ordered, qty shipped, qty pending, unit price, ext price
  // We handle multi-page by collecting all matches globally.
  const lineRe =
    /\b(\d+)\s+([\w\-+#]+)\s+MFG Part No:\s+([\w\-+#]+)\s+([\s\S]+?)\s+IN\s+HS:(\d+)\s+ECCN:[\w]+\s+COO:[A-Z]{2,3}\s+(\d+)\s+(\d+)\s+\d+\s+([\d,]+\.?\d*)\s+([\d,]+\.?\d*)/g;

  const seen = new Set<string>();
  const lines: ParsedLine[] = [];
  for (let m = lineRe.exec(text); m !== null; m = lineRe.exec(text)) {
    const mouserPart = m[2] ?? '';
    if (!mouserPart || seen.has(mouserPart)) continue; // skip duplicate from page headers
    seen.add(mouserPart);

    // Description: everything between mfgPart and "IN HS:" — collapse whitespace
    const description = (m[4] ?? '').trim().replace(/\s+/g, ' ');

    lines.push({
      description,
      partNumber: mouserPart, // Mouser catalog number (e.g. "700-MAXM86161EFD+T")
      mpn: (m[3] ?? '').trim(), // manufacturer part number from "MFG Part No: <mpn>"
      hsnSac: m[5] ?? '',
      qty: Number.parseInt(m[7] ?? '0', 10), // qty shipped
      unitRate: parseNum(m[8] ?? '0'),
      amount: parseNum(m[9] ?? '0'),
    });
  }

  // --- Footer totals ---
  // "21,337.03 0.00 1,200.00 0.00 0.00 Paid by credit card INR 22,537.03"
  const footerMatch = text.match(/Paid by credit card\s+INR\s+([\d,]+\.?\d*)/);
  const total = footerMatch?.[1] ? parseNum(footerMatch[1]) : undefined;

  // Merchandise subtotal comes just before the footer block
  const subtotalMatch = text.match(
    /([\d,]+\.\d{2})\s+[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s+Paid by credit card/,
  );
  const subtotal = subtotalMatch?.[1] ? parseNum(subtotalMatch[1]) : undefined;

  return {
    vendor: 'mouser',
    supplierName: 'Mouser Electronics',
    invoiceNumber: invoiceNo,
    invoiceDate,
    currency: 'INR',
    lines,
    subtotal,
    total,
  };
}
