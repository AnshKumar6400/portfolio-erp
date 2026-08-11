import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extractPdfText } from '@/server/invoice-parsers/extract-text';
import { detectVendor } from '@/server/invoice-parsers/index';
import { parse } from '@/server/invoice-parsers/mouser';
import type { ParsedInvoice } from '@/server/invoice-parsers/types';
import { beforeAll, describe, expect, it } from 'vitest';

const PDF_PATH = resolve(__dirname, '../../../../../docs/PDFS/84374405_611C01B_2025-05-01.pdf');

let invoice: ParsedInvoice;
const HAS_PDF = existsSync(PDF_PATH);

beforeAll(async () => {
  if (!HAS_PDF) return;
  const bytes = new Uint8Array(readFileSync(PDF_PATH));
  const text = await extractPdfText(bytes);
  invoice = parse(text);
});

describe.skipIf(!HAS_PDF)('Mouser parser', () => {
  it('detects vendor as mouser', async () => {
    const bytes = new Uint8Array(readFileSync(PDF_PATH));
    const text = await extractPdfText(bytes);
    expect(detectVendor(text)).toBe('mouser');
  });

  it('parses correct vendor id', () => {
    expect(invoice.vendor).toBe('mouser');
  });

  it('parses correct invoice number', () => {
    expect(invoice.invoiceNumber).toBe('84374405');
  });

  it('parses correct invoice date', () => {
    expect(invoice.invoiceDate).toBe('2025-05-01');
  });

  it('parses currency as INR', () => {
    expect(invoice.currency).toBe('INR');
  });

  it('parses at least 2 line items', () => {
    expect(invoice.lines.length).toBeGreaterThanOrEqual(2);
  });

  it('spot-check line 1: MAXM86161EFD+T, qty 4, unitRate 924.81', () => {
    // Line 1 is optical biosensor
    const line1 = invoice.lines[0];
    if (!line1) throw new Error('Expected first invoice line');
    // partNumber is the Mouser catalog number; mpn is the manufacturer part number
    expect(line1.partNumber).toBe('700-MAXM86161EFD+T');
    expect(line1.mpn).toBe('MAXM86161EFD+T');
    expect(line1.qty).toBe(4);
    expect(line1.unitRate).toBeCloseTo(924.81, 1);
  });

  it('spot-check line 2: MAX30003CTI+, qty 3, unitRate 1316.31', () => {
    const line2 = invoice.lines[1];
    if (!line2) throw new Error('Expected second invoice line');
    expect(line2.partNumber).toBe('700-MAX30003CTI+');
    expect(line2.mpn).toBe('MAX30003CTI+');
    expect(line2.qty).toBe(3);
    expect(line2.unitRate).toBeCloseTo(1316.31, 1);
  });

  it('all Mouser lines have mpn set', () => {
    for (const line of invoice.lines) {
      expect(line.mpn).toBeTruthy();
    }
  });

  it('parses grand total as 22537.03', () => {
    expect(invoice.total).toBeCloseTo(22537.03, 1);
  });

  it('all lines have positive qty and unitRate', () => {
    for (const line of invoice.lines) {
      expect(line.qty).toBeGreaterThan(0);
      expect(line.unitRate).toBeGreaterThan(0);
    }
  });
});
