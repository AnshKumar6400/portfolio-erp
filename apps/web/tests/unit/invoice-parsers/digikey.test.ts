import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@/server/invoice-parsers/digikey';
import { extractPdfText } from '@/server/invoice-parsers/extract-text';
import { detectVendor } from '@/server/invoice-parsers/index';
import type { ParsedInvoice } from '@/server/invoice-parsers/types';
import { beforeAll, describe, expect, it } from 'vitest';

const PDF_PATH = resolve(__dirname, '../../../../../docs/PDFS/DK_INVOICE_123509324.pdf');

let invoice: ParsedInvoice;
const HAS_PDF = existsSync(PDF_PATH);

beforeAll(async () => {
  if (!HAS_PDF) return;
  const bytes = new Uint8Array(readFileSync(PDF_PATH));
  const text = await extractPdfText(bytes);
  invoice = parse(text);
});

describe.skipIf(!HAS_PDF)('DigiKey parser', () => {
  it('detects vendor as digikey', async () => {
    const bytes = new Uint8Array(readFileSync(PDF_PATH));
    const text = await extractPdfText(bytes);
    expect(detectVendor(text)).toBe('digikey');
  });

  it('parses correct vendor id', () => {
    expect(invoice.vendor).toBe('digikey');
  });

  it('parses correct invoice number', () => {
    expect(invoice.invoiceNumber).toBe('123509324');
  });

  it('parses correct invoice date', () => {
    expect(invoice.invoiceDate).toBe('2026-04-02');
  });

  it('parses currency as INR', () => {
    expect(invoice.currency).toBe('INR');
  });

  it('parses at least 2 line items', () => {
    expect(invoice.lines.length).toBeGreaterThanOrEqual(2);
  });

  it('spot-check line 1: LTC2955CDDB-1, qty 2, unitRate ~607.57', () => {
    const line1 = invoice.lines[0];
    if (!line1) throw new Error('Expected first invoice line');
    // mpn holds the manufacturer part number; partNumber holds the DigiKey catalog SKU
    expect(line1.mpn).toMatch(/LTC2955CDDB-1/);
    expect(line1.manufacturer).toBeTruthy();
    expect(line1.qty).toBe(2);
    expect(line1.unitRate).toBeCloseTo(607.57, 1);
  });

  it('spot-check line 3: BQ24610RGER, qty 3, unitRate ~437.97', () => {
    const line3 = invoice.lines[2];
    if (!line3) throw new Error('Expected third invoice line');
    expect(line3.mpn).toMatch(/BQ24610RGER/);
    expect(line3.qty).toBe(3);
    expect(line3.unitRate).toBeCloseTo(437.97, 1);
  });

  it('all DigiKey lines have mpn and manufacturer set', () => {
    for (const line of invoice.lines) {
      expect(line.mpn).toBeTruthy();
      expect(line.manufacturer).toBeTruthy();
    }
  });

  it('parses grand total as 31009.44', () => {
    expect(invoice.total).toBeCloseTo(31009.44, 1);
  });

  it('all lines have positive qty and unitRate', () => {
    for (const line of invoice.lines) {
      expect(line.qty).toBeGreaterThan(0);
      expect(line.unitRate).toBeGreaterThan(0);
    }
  });
});
