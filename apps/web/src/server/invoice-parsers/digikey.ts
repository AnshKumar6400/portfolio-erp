import type { ParsedInvoice, ParsedLine } from './types';

/**
 * Parse a DigiKey Electronics invoice.
 *
 * Signature: "DIGIKEY ELECTRONICS" or "digikey.in"
 *
 * Line format (merged pages, one big string):
 *   <n> <qtyOrd> <qtyCancelled> <qtyShip> PART: <partNo> MFG : <mfg> / <mfgPart> DESC: <desc> <unitPrice> <extAmount>
 *   COO : ... ECCN: ... HTSUS: ...
 *
 * Footer:
 *   Sales Amount ** Charges subtotal ** Total charged to credit card ... <amount> <amount> <amount> INR ₹
 *   or: <amount> <amount> <amount> INR ₹ Incoterm
 */

function parseNum(s: string): number {
  return Number.parseFloat(s.replace(/[₹,]/g, '').trim());
}

/** Convert DigiKey date "02-Apr-2026" to ISO. */
function parseDkDate(raw: string): string {
  const months: Record<string, string> = {
    Jan: '01',
    Feb: '02',
    Mar: '03',
    Apr: '04',
    May: '05',
    Jun: '06',
    Jul: '07',
    Aug: '08',
    Sep: '09',
    Oct: '10',
    Nov: '11',
    Dec: '12',
  };
  const m = raw.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (!m) return raw;
  const day = (m[1] ?? '01').padStart(2, '0');
  const mon = months[m[2] ?? ''] ?? '01';
  return `${m[3] ?? '0000'}-${mon}-${day}`;
}

export function parse(text: string): ParsedInvoice {
  // --- Invoice header ---
  const invoiceNoMatch = text.match(/Invoice\s*#\s*(\d+)/);
  const invoiceNo = invoiceNoMatch?.[1] ?? '';

  // In the merged PDF text all date labels collapse onto one line:
  // "Order Date: Invoice Date: Ship Date: Document Date: 02-Apr-2026/AUTO"
  // The date is the first dd-Mon-YYYY that appears after the header block.
  const invoiceDateMatch = text.match(
    /\b(\d{1,2}-(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-\d{4})\b/i,
  );
  const invoiceDate = invoiceDateMatch?.[1] ? parseDkDate(invoiceDateMatch[1]) : '';

  // --- Line items ---
  // Each line starts with a line number followed by qty ordered, cancelled, shipped.
  // Then PART: <partNo>  MFG : <mfg> / <mfgPart>  DESC: <desc>  <unitPrice>  <amount>
  // Followed by COO/ECCN/HTSUS on the next "token" group
  const lineRe =
    /\b(\d+)\s+(\d+)\s+\d+\s+(\d+)\s+PART:\s*([\w\-#+./]+)\s+MFG\s*:\s*(.+?)\s*\/\s*([\w\-#+.]+)\s+DESC:\s*(.+?)\s+([\d,]+\.?\d{5,}|[\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+COO/g;

  const seen = new Set<string>();
  const lines: ParsedLine[] = [];

  for (let m = lineRe.exec(text); m !== null; m = lineRe.exec(text)) {
    const partNo = (m[4] ?? '').trim();
    if (!partNo || seen.has(partNo)) continue;
    seen.add(partNo);

    const qtyShipped = Number.parseInt(m[3] ?? '0', 10);
    if (qtyShipped === 0) continue; // cancelled/unshipped

    lines.push({
      description: (m[7] ?? '').trim().replace(/\s+/g, ' '),
      partNumber: (m[4] ?? '').trim(), // DigiKey catalog part number
      mpn: (m[6] ?? '').trim(), // manufacturer part number
      manufacturer: (m[5] ?? '').trim(),
      qty: qtyShipped,
      unitRate: parseNum(m[8] ?? '0'),
      amount: parseNum(m[9] ?? '0'),
    });
  }

  // --- Footer totals ---
  // "31009.44 31009.44 31009.44 INR ₹ Incoterm"
  // Three identical amounts appear before "INR ₹"
  const footerMatch = text.match(/([\d,]+\.\d{2})\s+[\d,]+\.\d{2}\s+[\d,]+\.\d{2}\s+INR\s*[₹]/);
  const total = footerMatch?.[1] ? parseNum(footerMatch[1]) : undefined;

  return {
    vendor: 'digikey',
    supplierName: 'DigiKey Electronics',
    invoiceNumber: invoiceNo,
    invoiceDate,
    currency: 'INR',
    lines,
    total,
  };
}
