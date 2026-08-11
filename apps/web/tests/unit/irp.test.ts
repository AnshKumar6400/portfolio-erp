import {
  IrpAuthResponseSchema,
  IrpErrorResponseSchema,
  IrpResponseSchema,
  IrpSuccessResponseSchema,
} from '@/server/schemas/irp';
import { describe, expect, it } from 'vitest';

// ---------------------------------------------------------------------------
// IRP response Zod schema tests
// ---------------------------------------------------------------------------

const VALID_SUCCESS: unknown = {
  Status: 1,
  Data: {
    AckNo: '132310002006861',
    AckDt: '2026-04-01 10:00:00',
    Irn: `a${'b'.repeat(63)}`, // 64 chars
    SignedInvoice: 'eyJ...',
    SignedQRCode: 'eyJ...',
  },
};

const VALID_ERROR: unknown = {
  Status: 0,
  ErrorDetails: [{ ErrorCode: '2150', ErrorMessage: 'Duplicate IRN' }],
};

describe('IrpSuccessResponseSchema', () => {
  it('parses a valid success response', () => {
    const result = IrpSuccessResponseSchema.safeParse(VALID_SUCCESS);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.Status).toBe(1);
      expect(result.data.Data.Irn).toHaveLength(64);
    }
  });

  it('rejects IRN shorter than 64 chars', () => {
    const bad = {
      Status: 1,
      Data: { ...(VALID_SUCCESS as { Data: Record<string, unknown> }).Data, Irn: 'short' },
    };
    expect(IrpSuccessResponseSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects Status:0 as success', () => {
    expect(IrpSuccessResponseSchema.safeParse({ Status: 0, Data: {} }).success).toBe(false);
  });
});

describe('IrpErrorResponseSchema', () => {
  it('parses a valid error response', () => {
    const result = IrpErrorResponseSchema.safeParse(VALID_ERROR);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.Status).toBe(0);
      expect(result.data.ErrorDetails[0]?.ErrorCode).toBe('2150');
    }
  });

  it('rejects Status:1 as error', () => {
    expect(IrpErrorResponseSchema.safeParse({ Status: 1, ErrorDetails: [] }).success).toBe(false);
  });
});

describe('IrpResponseSchema (discriminated union)', () => {
  it('routes Status:1 to success branch', () => {
    const result = IrpResponseSchema.safeParse(VALID_SUCCESS);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.Status).toBe(1);
  });

  it('routes Status:0 to error branch', () => {
    const result = IrpResponseSchema.safeParse(VALID_ERROR);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.Status).toBe(0);
  });

  it('rejects a malformed payload (missing Status)', () => {
    expect(IrpResponseSchema.safeParse({ foo: 'bar' }).success).toBe(false);
  });

  it('rejects an unrecognised Status value', () => {
    expect(IrpResponseSchema.safeParse({ Status: 2, Data: {} }).success).toBe(false);
  });
});

describe('IrpAuthResponseSchema', () => {
  it('parses a valid auth response', () => {
    const payload = {
      Status: 1,
      Data: { AuthToken: 'tok123', TokenExpiry: '2026-04-01 11:00:00', IsTokenProvided: false },
    };
    const result = IrpAuthResponseSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('rejects missing AuthToken', () => {
    const bad = { Status: 1, Data: { TokenExpiry: '2026-04-01 11:00:00' } };
    expect(IrpAuthResponseSchema.safeParse(bad).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// IRN retry backoff logic (mirrors irn-retry/route.ts — tested inline)
// ---------------------------------------------------------------------------

const BACKOFF_SECONDS = [0, 30, 120, 600, 3600];

function nextRetryAt(retryCount: number): Date {
  const delaySecs = BACKOFF_SECONDS[Math.min(retryCount, BACKOFF_SECONDS.length - 1)] ?? 3600;
  return new Date(Date.now() + delaySecs * 1000);
}

describe('IRN retry backoff', () => {
  it('first retry (count=0) fires immediately (0s delay)', () => {
    const before = Date.now();
    const t = nextRetryAt(0).getTime();
    expect(t).toBeGreaterThanOrEqual(before);
    expect(t - before).toBeLessThan(100);
  });

  it('second retry (count=1) delays ~30s', () => {
    const before = Date.now();
    const t = nextRetryAt(1).getTime();
    expect(t - before).toBeGreaterThanOrEqual(29_900);
    expect(t - before).toBeLessThan(30_200);
  });

  it('third retry (count=2) delays ~120s', () => {
    const before = Date.now();
    const t = nextRetryAt(2).getTime();
    expect(t - before).toBeGreaterThanOrEqual(119_900);
    expect(t - before).toBeLessThan(120_200);
  });

  it('fourth retry (count=3) delays ~600s', () => {
    const before = Date.now();
    const t = nextRetryAt(3).getTime();
    expect(t - before).toBeGreaterThanOrEqual(599_900);
    expect(t - before).toBeLessThan(600_200);
  });

  it('caps at 3600s for retryCount beyond the table', () => {
    const before = Date.now();
    const t = nextRetryAt(99).getTime();
    expect(t - before).toBeGreaterThanOrEqual(3_599_900);
    expect(t - before).toBeLessThan(3_600_200);
  });
});
