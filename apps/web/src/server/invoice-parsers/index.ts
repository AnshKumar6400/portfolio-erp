export type { ParsedInvoice, ParsedLine, VendorId } from './types';
export { extractPdfText } from './extract-text';

import { parse as parseDigiKey } from './digikey';
import { parse as parseEvelta } from './evelta';
import { parse as parseMouser } from './mouser';
import { parse as parseRoubu } from './robu';
import type { ParsedInvoice, VendorId } from './types';

/**
 * Detect which vendor issued an invoice based on known signature strings.
 * Returns null when no known vendor is detected (caller should fall back to AI).
 */
export function detectVendor(text: string): VendorId | null {
  // Mouser: Federal ID in every page header
  if (text.includes('Federal ID# 61-1520598')) return 'mouser';

  // DigiKey: company name appears on every page
  if (text.includes('DIGIKEY ELECTRONICS') || text.includes('digikey.in')) return 'digikey';

  // Evelta: unique GSTIN
  if (text.includes('27AADCE2693R1ZX') || text.includes('evelta.com')) return 'evelta';

  // Robu / Macfos: company name or GSTIN
  if (
    text.includes('MACFOS LIMITED') ||
    text.includes('27AALCM3536H1ZA') ||
    text.includes('robu.in')
  )
    return 'robu';

  return null;
}

/**
 * Detect the vendor and parse the invoice text into a structured shape.
 * Returns null if the vendor cannot be identified (caller should use AI fallback).
 */
export function parseInvoice(text: string): ParsedInvoice | null {
  const vendor = detectVendor(text);
  if (!vendor) return null;

  switch (vendor) {
    case 'mouser':
      return parseMouser(text);
    case 'digikey':
      return parseDigiKey(text);
    case 'evelta':
      return parseEvelta(text);
    case 'robu':
      return parseRoubu(text);
  }
}
