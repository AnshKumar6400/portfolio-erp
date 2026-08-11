import type { ParsedInvoice, ParsedLine } from './types';

/**
 * Parse a Robu.in / Macfos Limited invoice.
 *
 * Signature: "MACFOS LIMITED" or "robu.in" or GSTIN "27AALCM3536H1ZA"
 *
 * Line format (all on one logical line):
 *   <n> [<sku>] <desc> <hsn> ₹ <rate> <qty> ₹ <disc> ₹ <amount> ₹ <igstAmt> (<igst%>%) <discPct> ₹ <total>
 *
 * Example:
 *   1 [R175138] 3A 18650 Lithium Battery Charger Module with Battery box 5V Type-C
 *     85439000 ₹ 239.210000 1.00 ₹ 10.73 ₹ 239.21 ₹ 43.06 (18.0%) 3.66 ₹ 282.27
 *
 * Footer:
 *   ... Subtotal ₹ 590.59  Taxes ₹ 106.31  Total ₹ 696.90
 */

function parseNum(s: string): number {
  return Number.parseFloat(s.replace(/[₹,\s]/g, ''));
}

/** Convert "27/05/2026" to ISO. */
function parseRobuDate(raw: string): string {
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return raw;
  return `${m[3] ?? '0000'}-${(m[2] ?? '01').padStart(2, '0')}-${(m[1] ?? '01').padStart(2, '0')}`;
}

export function parse(text: string): ParsedInvoice {
  // --- Invoice header ---
  // "Invoice# INV2627/76659"
  const invoiceNoMatch = text.match(/Invoice#\s+([\w/\-]+)/);
  const invoiceNo = invoiceNoMatch?.[1] ?? '';

  const invoiceDateMatch = text.match(/Invoice Date:\s*(\d{1,2}\/\d{1,2}\/\d{4})/);
  const invoiceDate = invoiceDateMatch?.[1] ? parseRobuDate(invoiceDateMatch[1]) : '';

  // Supplier GSTIN is Macfos: "27AALCM3536H1ZA"
  const supplierGstin = text.includes('27AALCM3536H1ZA') ? '27AALCM3536H1ZA' : undefined;

  // --- Line items ---
  // Pattern:
  //   <lineNum> [<sku>] <description> <hsn> ₹ <rate> <qty>.00 ₹ <discAmt> ₹ <amount> ₹ <igstAmt> (<igstPct>%) <discPct> ₹ <total>
  // The SKU is optional (in square brackets).
  const lineRe =
    /\b(\d+)\s+(?:\[([^\]]+)\]\s+)?([\s\S]+?)\s+(\d{6,8})\s+₹\s+([\d.]+)\s+([\d.]+)\s+₹\s+[\d.]+\s+₹\s+([\d.]+)\s+₹\s+[\d.]+\s+\((\d+(?:\.\d+)?)%\)\s+[\d.]+\s+₹\s+([\d.]+)/g;

  const lines: ParsedLine[] = [];
  for (let m = lineRe.exec(text); m !== null; m = lineRe.exec(text)) {
    const desc = (m[3] ?? '').trim().replace(/\s+/g, ' ');
    // Skip if description is very short (likely a false match)
    if (desc.length < 3) continue;

    lines.push({
      description: desc,
      partNumber: m[2] ? m[2].trim() : undefined,
      hsnSac: m[4] ?? '',
      qty: Number.parseFloat(m[6] ?? '0'),
      unitRate: parseNum(m[5] ?? '0'),
      gstRate: Number.parseFloat(m[8] ?? '0'),
      amount: parseNum(m[7] ?? '0'),
    });
  }

  // --- Footer totals ---
  const subtotalMatch = text.match(/Subtotal\s+₹\s*([\d,]+\.?\d*)/);
  const subtotal = subtotalMatch?.[1] ? parseNum(subtotalMatch[1]) : undefined;

  const taxMatch = text.match(/Taxes\s+₹\s*([\d,]+\.?\d*)/);
  const tax = taxMatch?.[1] ? parseNum(taxMatch[1]) : undefined;

  const totalMatch = text.match(/\bTotal\s+₹\s*([\d,]+\.?\d*)/);
  const total = totalMatch?.[1] ? parseNum(totalMatch[1]) : undefined;

  return {
    vendor: 'robu',
    supplierName: 'Macfos Limited',
    supplierGstin,
    invoiceNumber: invoiceNo,
    invoiceDate,
    currency: 'INR',
    lines,
    subtotal,
    tax,
    total,
  };
}
