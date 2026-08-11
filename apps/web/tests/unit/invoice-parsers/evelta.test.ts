import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@/server/invoice-parsers/evelta';
import { extractPdfText } from '@/server/invoice-parsers/extract-text';
import { detectVendor } from '@/server/invoice-parsers/index';
import type { ParsedInvoice } from '@/server/invoice-parsers/types';
import { beforeAll, describe, expect, it } from 'vitest';

const PDF_PATH = resolve(__dirname, '../../../../../docs/PDFS/IN27-007561.pdf');

let invoice: ParsedInvoice;
const HAS_PDF = existsSync(PDF_PATH);

beforeAll(async () => {
  if (!HAS_PDF) return;
  const bytes = new Uint8Array(readFileSync(PDF_PATH));
  const text = await extractPdfText(bytes);
  invoice = parse(text);
});

describe.skipIf(!HAS_PDF)('Evelta parser', () => {
  it('detects vendor as evelta', async () => {
    const bytes = new Uint8Array(readFileSync(PDF_PATH));
    const text = await extractPdfText(bytes);
    expect(detectVendor(text)).toBe('evelta');
  });

  it('parses correct vendor id', () => {
    expect(invoice.vendor).toBe('evelta');
  });

  it('parses correct invoice number', () => {
    expect(invoice.invoiceNumber).toBe('IN27-007561');
  });

  it('parses correct invoice date', () => {
    expect(invoice.invoiceDate).toBe('2026-05-29');
  });

  it('parses supplier GSTIN', () => {
    expect(invoice.supplierGstin).toBe('27AADCE2693R1ZX');
  });

  it('parses currency as INR', () => {
    expect(invoice.currency).toBe('INR');
  });

  it('parses at least 2 line items', () => {
    expect(invoice.lines.length).toBeGreaterThanOrEqual(2);
  });

  it('spot-check line 1: SEN0600, qty 2, unitRate 2574', () => {
    const line1 = invoice.lines[0];
    if (!line1) throw new Error('Expected first invoice line');
    expect(line1.partNumber).toMatch(/SEN0600/);
    expect(line1.qty).toBe(2);
    expect(line1.unitRate).toBeCloseTo(2574.0, 0);
  });

  it('spot-check line 2: Freight, qty 1, unitRate 45', () => {
    const line2 = invoice.lines[1];
    if (!line2) throw new Error('Expected second invoice line');
    expect(line2.description.toLowerCase()).toContain('freight');
    expect(line2.qty).toBe(1);
    expect(line2.unitRate).toBeCloseTo(45.0, 0);
  });

  it('parses grand total as approximately 6051.00', () => {
    expect(invoice.total).toBeCloseTo(6051.0, 0);
  });

  it('parses subtotal', () => {
    expect(invoice.subtotal).toBeCloseTo(5193.0, 0);
  });
});
