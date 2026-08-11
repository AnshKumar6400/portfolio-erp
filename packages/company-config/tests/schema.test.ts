import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CompanyConfigSchema } from '../src/schema.js';

const COMPANY_JSON_PATH = join(__dirname, '../../../config/company.json');
const HAS_CONFIG = existsSync(COMPANY_JSON_PATH);

describe.skipIf(!HAS_CONFIG)('CompanyConfigSchema — parses /config/company.json', () => {
  it('parses the real company.json without errors', () => {
    const raw = JSON.parse(readFileSync(COMPANY_JSON_PATH, 'utf-8')) as unknown;
    const result = CompanyConfigSchema.safeParse(raw);

    if (!result.success) {
      const issues = result.error.issues
        .map((i) => `  ${i.path.join('.')}: ${i.message}`)
        .join('\n');
      throw new Error(`company.json failed schema validation:\n${issues}`);
    }

    expect(result.success).toBe(true);
  });

  it('produces a legalEntity.pan matching AAAAA9999A pattern', () => {
    const raw = JSON.parse(readFileSync(COMPANY_JSON_PATH, 'utf-8')) as unknown;
    const config = CompanyConfigSchema.parse(raw);
    expect(config.legalEntity.pan).toMatch(/^[A-Z]{5}[0-9]{4}[A-Z]$/);
  });

  it('produces a 15-character gst.gstin', () => {
    const raw = JSON.parse(readFileSync(COMPANY_JSON_PATH, 'utf-8')) as unknown;
    const config = CompanyConfigSchema.parse(raw);
    expect(config.gst.gstin).toHaveLength(15);
    expect(config.gst.gstin).toMatch(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/);
  });

  it('produces a valid IFSC for the primary bank account', () => {
    const raw = JSON.parse(readFileSync(COMPANY_JSON_PATH, 'utf-8')) as unknown;
    const config = CompanyConfigSchema.parse(raw);
    expect(config.banking.primary.ifsc).toMatch(/^[A-Z]{4}0[A-Z0-9]{6}$/);
  });

  it('has at least one business unit', () => {
    const raw = JSON.parse(readFileSync(COMPANY_JSON_PATH, 'utf-8')) as unknown;
    const config = CompanyConfigSchema.parse(raw);
    expect(config.businessUnits.length).toBeGreaterThan(0);
  });

  it('has a 6-digit pincode', () => {
    const raw = JSON.parse(readFileSync(COMPANY_JSON_PATH, 'utf-8')) as unknown;
    const config = CompanyConfigSchema.parse(raw);
    expect(config.registeredAddress.pincode).toMatch(/^\d{6}$/);
  });
});

describe('CompanyConfigSchema — rejects invalid inputs', () => {
  it('rejects a config with an invalid PAN', () => {
    const result = CompanyConfigSchema.safeParse({ legalEntity: { pan: 'INVALID' } });
    expect(result.success).toBe(false);
  });

  it('rejects a config with a malformed GSTIN', () => {
    const result = CompanyConfigSchema.safeParse({ gst: { gstin: 'NOT_A_GSTIN' } });
    expect(result.success).toBe(false);
  });
});
