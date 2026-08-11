import { describe, expect, it } from 'vitest';
import { mergeOverrides } from '../src/overrides.js';
import { defineCompany } from '../src/testing.js';

const base = defineCompany();

describe('mergeOverrides', () => {
  it('returns a new object, not the same reference as base', () => {
    const result = mergeOverrides(base, {});
    expect(result).not.toBe(base);
  });

  it('deep-merges a changed gst field without touching sibling fields', () => {
    const result = mergeOverrides(base, {
      gst: { ...base.gst, lutRequired: true },
    });
    expect(result.gst.lutRequired).toBe(true);
    expect(result.gst.gstin).toBe(base.gst.gstin);
    expect(result.gst.ewayBillEnabled).toBe(base.gst.ewayBillEnabled);
  });

  it('preserves unrelated top-level sections unchanged', () => {
    const result = mergeOverrides(base, {
      operationalDefaults: { ...base.operationalDefaults, showQrCodeForUpi: true },
    });
    expect(result.operationalDefaults.showQrCodeForUpi).toBe(true);
    expect(result.banking.primary.ifsc).toBe(base.banking.primary.ifsc);
  });

  it('returns a frozen (immutable) config object', () => {
    const result = mergeOverrides(base, {});
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('throws when the merged result has an invalid GSTIN', () => {
    expect(() =>
      mergeOverrides(base, {
        gst: { ...base.gst, gstin: 'INVALID_GSTIN' },
      }),
    ).toThrow();
  });

  it('can update the primary bank account number', () => {
    const result = mergeOverrides(base, {
      banking: {
        primary: { ...base.banking.primary, accountNumber: '9999999999' },
      },
    });
    expect(result.banking.primary.accountNumber).toBe('9999999999');
  });
});
