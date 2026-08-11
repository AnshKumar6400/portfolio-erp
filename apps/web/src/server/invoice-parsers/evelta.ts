import type { ParsedInvoice, ParsedLine } from './types';

/**
 * Parse an Evelta Electronics invoice.
 *
 * Signature: GSTIN "27AADCE2693R1ZX" or "evelta.com"
 *
 * Line format:
 *   <n> <itemName> SKU : <sku> HSN: <hsn> (or SAC: <sac>) <qty> Pcs <rate> <igst%>% <igstAmt> <amount>
 *
 * Footer:
 *   Sub Total <x>
 *   Discount (-) <x>
 *   Total Taxable Amount <x>
 *   IGST18 (18%) <x>
 *   Rounding <x>
 *   Total ₹<grand>
 */

function parseNum(s: string): number {
  return Number.parseFloat(s.replace(/[₹,\s]/g, ''));
}

/** Convert "29/05/2026" to ISO. */
function parseEveltaDate(raw: string): string {
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return raw;
  return `${m[3] ?? '0000'}-${(m[2] ?? '01').padStart(2, '0')}-${(m[1] ?? '01').padStart(2, '0')}`;
}

export function parse(text: string): ParsedInvoice {
  // --- Invoice header ---
  const invoiceNoMatch = text.match(/Invoice#\s+([\w\-]+)/);
  const invoiceNo = invoiceNoMatch?.[1] ?? '';

  const invoiceDateMatch = text.match(/Invoice Date\s*:\s*(\d{1,2}\/\d{1,2}\/\d{4})/);
  const invoiceDate = invoiceDateMatch?.[1] ? parseEveltaDate(invoiceDateMatch[1]) : '';

  const gstinMatch = text.match(/GSTIN:\s*([\w]+)/);
  const supplierGstin = gstinMatch?.[1] ?? undefined;

  // --- Line items ---
  // Pattern: line number, item description, "SKU :" sku, "HSN:" or "SAC:" code,
  //          qty "Pcs", rate, igst%, igstAmt, amount
  // Example:
  //   1 SEN0600 SKU : 147-SEN0600 HSN: 90319000 2 Pcs 2,574.00 18% 914.96 5,148.00
  //   2 Freight SKU : Freight SAC: 996729 1 Pcs 45.00 18% 8.00 45.00
  const lineRe =
    /\b(\d+)\s+([\w\s,/\-()]+?)\s+SKU\s*:\s*([\w\-]+)\s+(?:HSN|SAC):\s*(\d+)\s+(\d+)\s+Pcs\s+([\d,]+\.?\d*)\s+(\d+(?:\.\d+)?)%\s+([\d,]+\.?\d*)\s+([\d,]+\.?\d*)/g;

  const lines: ParsedLine[] = [];
  for (let m = lineRe.exec(text); m !== null; m = lineRe.exec(text)) {
    const gstRate = Number.parseFloat(m[7] ?? '0');
    lines.push({
      description: (m[2] ?? '').trim().replace(/\s+/g, ' '),
      partNumber: (m[3] ?? '').trim(),
      hsnSac: m[4] ?? '',
      qty: Number.parseInt(m[5] ?? '0', 10),
      unitRate: parseNum(m[6] ?? '0'),
      gstRate,
      amount: parseNum(m[9] ?? '0'),
    });
  }

  // --- Footer ---
  const subTotalMatch = text.match(/Sub Total\s+([\d,]+\.?\d*)/);
  const subtotal = subTotalMatch?.[1] ? parseNum(subTotalMatch[1]) : undefined;

  const taxMatch = text.match(/IGST\d+\s*\(\d+%\)\s+([\d,]+\.?\d*)/);
  const tax = taxMatch?.[1] ? parseNum(taxMatch[1]) : undefined;

  // The footer "Total ₹6,051.00"
  const grandMatch = text.match(/\bTotal\s+₹([\d,]+\.?\d*)/);
  const total = grandMatch?.[1] ? parseNum(grandMatch[1]) : undefined;

  return {
    vendor: 'evelta',
    supplierName: 'Evelta Electronics Pvt Ltd',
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
