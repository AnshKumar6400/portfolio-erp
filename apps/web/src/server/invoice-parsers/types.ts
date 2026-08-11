export type VendorId = 'mouser' | 'digikey' | 'evelta' | 'robu';

export interface ParsedLine {
  description: string;
  /** Vendor-specific SKU / catalog number (e.g. DigiKey part#, Mouser part#, Evelta SKU). */
  partNumber?: string;
  /**
   * Manufacturer Part Number — the canonical cross-vendor identity key.
   * Set by DigiKey (from `MFG : <mfg> / <mpn>`) and Mouser (from `MFG Part No: <mpn>`).
   * Left undefined for Evelta and Robu (no MPN on their invoices).
   */
  mpn?: string;
  /** Manufacturer name — set by DigiKey; best-effort for Mouser. */
  manufacturer?: string;
  hsnSac?: string;
  qty: number;
  unitRate: number;
  gstRate?: number;
  amount?: number;
}

export interface ParsedInvoice {
  vendor: VendorId;
  supplierName: string;
  supplierGstin?: string;
  invoiceNumber: string;
  invoiceDate: string; // ISO YYYY-MM-DD
  currency: string;
  lines: ParsedLine[];
  subtotal?: number;
  tax?: number;
  total?: number;
}
