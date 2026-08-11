import { describe, expect, it } from 'vitest';
import {
  formatBankAccount,
  formatGSTIN,
  formatLetterheadHeader,
  formatRegisteredAddressMultiline,
  formatRegisteredAddressOneLine,
} from '../src/formatters.js';
import { defineCompany } from '../src/testing.js';

const config = defineCompany();

describe('formatGSTIN', () => {
  it('inserts spaces at canonical GSTIN segment boundaries', () => {
    expect(formatGSTIN('36AAAAA0000A1Z5')).toBe('36 AAAAA0000A 1 Z 5');
  });

  it('returns the input unchanged when it is not 15 characters', () => {
    expect(formatGSTIN('SHORT')).toBe('SHORT');
  });

  it('produces 5 space-separated segments', () => {
    const formatted = formatGSTIN('36AAAAA0000A1Z5');
    expect(formatted.split(' ')).toHaveLength(5);
  });
});

describe('formatBankAccount', () => {
  it('puts the bank name on the first line', () => {
    const bank = config.banking.primary;
    const result = formatBankAccount(bank);
    expect(result.split('\n')[0]).toBe(bank.bankName);
  });

  it('includes the IFSC code', () => {
    const result = formatBankAccount(config.banking.primary);
    expect(result).toContain('IFSC:');
  });

  it('omits the SWIFT line when swift is null', () => {
    const bank = { ...config.banking.primary, swift: null };
    expect(formatBankAccount(bank)).not.toContain('SWIFT');
  });

  it('includes the SWIFT line when swift is provided', () => {
    const bank = { ...config.banking.primary, swift: 'KKBKINBB' };
    expect(formatBankAccount(bank)).toContain('SWIFT: KKBKINBB');
  });
});

describe('formatRegisteredAddressMultiline', () => {
  it('returns a non-empty array with no blank strings', () => {
    const lines = formatRegisteredAddressMultiline(config.registeredAddress);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l.trim().length).toBeGreaterThan(0);
  });

  it('places line1 as the first element', () => {
    const lines = formatRegisteredAddressMultiline(config.registeredAddress);
    expect(lines[0]).toBe(config.registeredAddress.line1);
  });

  it('skips an empty line2', () => {
    const addr = { ...config.registeredAddress, line2: '' };
    const lines = formatRegisteredAddressMultiline(addr);
    expect(lines.every((l) => l.trim().length > 0)).toBe(true);
  });

  it('includes the pincode in the output', () => {
    const lines = formatRegisteredAddressMultiline(config.registeredAddress);
    expect(lines.join('\n')).toContain(config.registeredAddress.pincode);
  });
});

describe('formatRegisteredAddressOneLine', () => {
  it('returns a single string without newlines', () => {
    const result = formatRegisteredAddressOneLine(config.registeredAddress);
    expect(result).not.toContain('\n');
    expect(result).toContain(',');
  });
});

describe('formatLetterheadHeader', () => {
  it('starts with the trade name', () => {
    const lines = formatLetterheadHeader(config);
    expect(lines[0]).toBe(config.legalEntity.tradeName);
  });

  it('includes a "GSTIN:" label', () => {
    const header = formatLetterheadHeader(config).join('\n');
    expect(header).toContain('GSTIN:');
  });

  it('includes the CIN', () => {
    const header = formatLetterheadHeader(config).join('\n');
    expect(header).toContain(config.legalEntity.cin);
  });
});
