import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extractPdfText } from '@/server/invoice-parsers/extract-text';
import { detectVendor } from '@/server/invoice-parsers/index';
import { parse } from '@/server/invoice-parsers/robu';
import type { ParsedInvoice } from '@/server/invoice-parsers/types';
import { beforeAll, describe, expect, it } from 'vitest';

const PDF_PATH = resolve(__dirname, '../../../../../docs/PDFS/invoice_3503291.pdf');

let invoice: ParsedInvoice;
const HAS_PDF = existsSync(PDF_PATH);

beforeAll(async () => {
  if (!HAS_PDF) return;
  const bytes = new Uint8Array(readFileSync(PDF_PATH));
  const text = await extractPdfText(bytes);
  invoice = parse(text);
});

describe.skipIf(!HAS_PDF)('Robu/Macfos parser', () => {
  it('detects vendor as robu', async () => {
    const bytes = new Uint8Array(readFileSync(PDF_PATH));
    const text = await extractPdfText(bytes);
    expect(detectVendor(text)).toBe('robu');
  });

  it('parses correct vendor id', () => {
    expect(invoice.vendor).toBe('robu');
  });

  it('parses correct invoice number', () => {
    expect(invoice.invoiceNumber).toBe('INV2627/76659');
  });

  it('parses correct invoice date', () => {
    expect(invoice.invoiceDate).toBe('2026-05-27');
  });

  it('parses supplier GSTIN', () => {
    expect(invoice.supplierGstin).toBe('27AALCM3536H1ZA');
  });

  it('parses currency as INR', () => {
    expect(invoice.currency).toBe('INR');
  });

  it('parses at least 2 line items', () => {
    expect(invoice.lines.length).toBeGreaterThanOrEqual(2);
  });

  it('spot-check line 1: battery charger, qty 1, unitRate ~239.21', () => {
    const line1 = invoice.lines[0];
    if (!line1) throw new Error('Expected first invoice line');
    expect(line1.description.toLowerCase()).toContain('battery');
    expect(line1.qty).toBe(1);
    expect(line1.unitRate).toBeCloseTo(239.21, 1);
  });

  it('spot-check line 2: solder wire, qty 1, unitRate ~206.55', () => {
    const line2 = invoice.lines[1];
    if (!line2) throw new Error('Expected second invoice line');
    expect(line2.description.toLowerCase()).toContain('solder');
    expect(line2.qty).toBe(1);
    expect(line2.unitRate).toBeCloseTo(206.55, 1);
  });

  it('parses grand total as approximately 696.90', () => {
    expect(invoice.total).toBeCloseTo(696.9, 1);
  });

  it('parses subtotal as approximately 590.59', () => {
    expect(invoice.subtotal).toBeCloseTo(590.59, 1);
  });
});
