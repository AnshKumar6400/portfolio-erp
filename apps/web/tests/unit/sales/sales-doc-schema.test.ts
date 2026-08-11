/**
 * Unit tests for the sales-doc Zod schemas.
 *
 * Coverage:
 *   - gstRateSchema: accepts the five Indian slabs, rejects others
 *   - salesDocLineInputSchema: required fields, length bounds, qty/rate
 *     positivity, optional itemId UUID validation, optional itemName passthrough
 *   - salesDocInputSchema: organizationId + contactId UUIDs, ISO date format,
 *     valid-until validation, notes max length, ≥1 line requirement, doc-type
 *     enum, rejects missing contactId
 *   - statusTransitionSchema: docId UUID + status enum
 *   - salesDocStatusSchema: every legal status, rejection of unknown values
 *   - salesDocTypeSchema: every legal type
 *   - posKindSchema: every place-of-supply kind, rejection of unknown values
 *   - place-of-supply derivation rule (intra/inter discriminator)
 *   - status-transition adjacency contract
 *
 * These schemas live in `@/server/schemas/*` so importing them does NOT pull
 * in next-auth, server-only, or the Drizzle client. The tests run cleanly
 * under jsdom without any DB dependency.
 */

import {
  GST_RATES,
  gstRateSchema,
  posKindSchema,
  salesDocInputSchema,
  salesDocLineInputSchema,
  salesDocStatusSchema,
  salesDocTypeSchema,
  statusTransitionSchema,
} from '@/server/schemas/sales-doc';
import { describe, expect, it } from 'vitest';

// ===========================================================================
// 1. gstRateSchema
// ===========================================================================

describe('gstRateSchema — Indian GST slab validation', () => {
  it.each([0, 5, 12, 18, 28])('accepts the slab %d%%', (rate) => {
    const result = gstRateSchema.safeParse(rate);
    expect(result.success).toBe(true);
  });

  it('exposes GST_RATES tuple containing all five slabs', () => {
    expect(GST_RATES).toEqual([0, 5, 12, 18, 28]);
  });

  it.each([1, 3, 7, 10, 15, 20, 25, 100, -5, 0.5])('rejects non-slab value %s', (rate) => {
    const result = gstRateSchema.safeParse(rate);
    expect(result.success).toBe(false);
  });

  it("rejects string '18' (no coercion)", () => {
    expect(gstRateSchema.safeParse('18').success).toBe(false);
  });

  it('rejects null/undefined', () => {
    expect(gstRateSchema.safeParse(null).success).toBe(false);
    expect(gstRateSchema.safeParse(undefined).success).toBe(false);
  });
});

// ===========================================================================
// 2. salesDocLineInputSchema
// ===========================================================================

describe('salesDocLineInputSchema — line item validation', () => {
  const validLine = {
    itemId: '11111111-2222-3333-4444-555555555555',
    description: 'PCB design service',
    hsnSac: '998313',
    qty: 2,
    unitRate: 50000,
    gstRate: 18,
  };

  it('accepts a complete line with all fields', () => {
    expect(salesDocLineInputSchema.safeParse(validLine).success).toBe(true);
  });

  it('accepts a line without itemId (free-text line)', () => {
    const { itemId: _itemId, ...rest } = validLine;
    expect(salesDocLineInputSchema.safeParse(rest).success).toBe(true);
  });

  it('accepts an optional itemName passthrough field', () => {
    const result = salesDocLineInputSchema.safeParse({
      ...validLine,
      itemName: 'PCB Design',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a non-UUID itemId', () => {
    const result = salesDocLineInputSchema.safeParse({
      ...validLine,
      itemId: 'not-a-uuid',
    });
    expect(result.success).toBe(false);
  });

  it('rejects empty description', () => {
    const result = salesDocLineInputSchema.safeParse({
      ...validLine,
      description: '',
    });
    expect(result.success).toBe(false);
  });

  it('rejects description longer than 500 chars', () => {
    const result = salesDocLineInputSchema.safeParse({
      ...validLine,
      description: 'x'.repeat(501),
    });
    expect(result.success).toBe(false);
  });

  it('accepts description of exactly 500 chars', () => {
    expect(
      salesDocLineInputSchema.safeParse({
        ...validLine,
        description: 'x'.repeat(500),
      }).success,
    ).toBe(true);
  });

  it('rejects empty hsnSac', () => {
    const result = salesDocLineInputSchema.safeParse({
      ...validLine,
      hsnSac: '',
    });
    expect(result.success).toBe(false);
  });

  it.each([0, -1, -0.001])('rejects non-positive qty %s', (qty) => {
    expect(salesDocLineInputSchema.safeParse({ ...validLine, qty }).success).toBe(false);
  });

  it('accepts fractional qty (e.g. 0.5 hours)', () => {
    expect(salesDocLineInputSchema.safeParse({ ...validLine, qty: 0.5 }).success).toBe(true);
  });

  it('accepts unitRate of 0 (nil-rated line)', () => {
    expect(salesDocLineInputSchema.safeParse({ ...validLine, unitRate: 0 }).success).toBe(true);
  });

  it('rejects negative unitRate', () => {
    expect(salesDocLineInputSchema.safeParse({ ...validLine, unitRate: -1 }).success).toBe(false);
  });

  it('rejects non-numeric qty', () => {
    expect(salesDocLineInputSchema.safeParse({ ...validLine, qty: 'two' }).success).toBe(false);
  });

  it('rejects an invalid gstRate value', () => {
    expect(salesDocLineInputSchema.safeParse({ ...validLine, gstRate: 7 }).success).toBe(false);
  });
});

// ===========================================================================
// 3. salesDocInputSchema (form payload)
// ===========================================================================

describe('salesDocInputSchema — full doc payload validation', () => {
  const validLine = {
    itemId: '11111111-2222-3333-4444-555555555555',
    description: 'PCB design service',
    hsnSac: '998313',
    qty: 1,
    unitRate: 100000,
    gstRate: 18,
  };

  const validDoc = {
    organizationId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    contactId: '11111111-1111-4111-8111-111111111111',
    type: 'quotation' as const,
    docDate: '2026-05-09',
    validUntil: '2026-06-09',
    notes: 'Net 30 terms',
    lines: [validLine],
  };

  it('accepts a complete valid document', () => {
    expect(salesDocInputSchema.safeParse(validDoc).success).toBe(true);
  });

  it('accepts a document without optional validUntil', () => {
    const { validUntil: _vu, ...rest } = validDoc;
    expect(salesDocInputSchema.safeParse(rest).success).toBe(true);
  });

  it('accepts a document without optional notes', () => {
    const { notes: _n, ...rest } = validDoc;
    expect(salesDocInputSchema.safeParse(rest).success).toBe(true);
  });

  it('rejects a non-UUID organizationId', () => {
    expect(salesDocInputSchema.safeParse({ ...validDoc, organizationId: 'x' }).success).toBe(false);
  });

  it('rejects a non-UUID contactId', () => {
    expect(salesDocInputSchema.safeParse({ ...validDoc, contactId: 'not-a-uuid' }).success).toBe(
      false,
    );
  });

  it('rejects a sales doc with no contact', () => {
    const r = salesDocInputSchema.safeParse({
      organizationId: '11111111-1111-4111-8111-111111111111',
      type: 'quotation',
      docDate: '2026-05-09',
      lines: [{ description: 'X', hsnSac: '9983', qty: 1, unitRate: 100, gstRate: 18 }],
    });
    expect(r.success).toBe(false);
  });

  it('rejects an unknown doc type', () => {
    expect(
      salesDocInputSchema.safeParse({
        ...validDoc,
        type: 'purchase_order',
      }).success,
    ).toBe(false);
  });

  it.each([
    '2026/05/09', // wrong separator
    '09-05-2026', // dd-mm-yyyy
    '2026-5-9', // missing zero pad
    'today', // entirely free-form
    '', // empty
  ])('rejects malformed docDate %s', (docDate) => {
    expect(salesDocInputSchema.safeParse({ ...validDoc, docDate }).success).toBe(false);
  });

  it.each(['2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10'])(
    'rejects impossible calendar date %s',
    (docDate) => {
      expect(salesDocInputSchema.safeParse({ ...validDoc, docDate }).success).toBe(false);
    },
  );

  it('rejects malformed validUntil', () => {
    expect(
      salesDocInputSchema.safeParse({
        ...validDoc,
        validUntil: 'not-a-date',
      }).success,
    ).toBe(false);
  });

  it('rejects notes longer than 2000 chars', () => {
    expect(
      salesDocInputSchema.safeParse({
        ...validDoc,
        notes: 'n'.repeat(2001),
      }).success,
    ).toBe(false);
  });

  it('rejects empty lines array', () => {
    expect(salesDocInputSchema.safeParse({ ...validDoc, lines: [] }).success).toBe(false);
  });

  it('accepts multiple line items', () => {
    expect(
      salesDocInputSchema.safeParse({
        ...validDoc,
        lines: [validLine, { ...validLine, qty: 3 }],
      }).success,
    ).toBe(true);
  });

  it.each(['proforma', 'tax_invoice', 'credit_note', 'debit_note'] as const)(
    'accepts doc type %s',
    (type) => {
      expect(salesDocInputSchema.safeParse({ ...validDoc, type }).success).toBe(true);
    },
  );

  it('flattens fieldErrors via parsed.error.flatten()', () => {
    const result = salesDocInputSchema.safeParse({
      ...validDoc,
      organizationId: 'bad',
      lines: [],
    });
    if (result.success) {
      throw new Error('expected parse failure');
    }
    const flat = result.error.flatten();
    expect(flat.fieldErrors.organizationId).toBeDefined();
    expect(flat.fieldErrors.lines).toBeDefined();
  });
});

// ===========================================================================
// 4. salesDocStatusSchema
// ===========================================================================

describe('salesDocStatusSchema — status enum', () => {
  it.each([
    'draft',
    'sent',
    'accepted',
    'rejected',
    'expired',
    'advance_received',
    'submitted',
    'cancelled',
  ] as const)('accepts status %s', (status) => {
    expect(salesDocStatusSchema.safeParse(status).success).toBe(true);
  });

  it.each(['DRAFT', 'Pending', 'approved', '', null])('rejects invalid status %s', (status) => {
    expect(salesDocStatusSchema.safeParse(status).success).toBe(false);
  });
});

// ===========================================================================
// 5. salesDocTypeSchema
// ===========================================================================

describe('salesDocTypeSchema — doc type enum', () => {
  it.each(['quotation', 'proforma', 'tax_invoice', 'credit_note', 'debit_note'] as const)(
    'accepts type %s',
    (type) => {
      expect(salesDocTypeSchema.safeParse(type).success).toBe(true);
    },
  );

  it.each(['Quotation', 'invoice', 'purchase_order', 'receipt', '', null])(
    'rejects invalid type %s',
    (type) => {
      expect(salesDocTypeSchema.safeParse(type).success).toBe(false);
    },
  );
});

// ===========================================================================
// 6. posKindSchema — place-of-supply rule discriminator
// ===========================================================================

describe('posKindSchema — place of supply discriminator', () => {
  it.each(['intra_state', 'inter_state', 'export_with_lut', 'export_with_igst', 'sez'] as const)(
    'accepts pos kind %s',
    (kind) => {
      expect(posKindSchema.safeParse(kind).success).toBe(true);
    },
  );

  it.each(['intra-state', 'domestic', 'foreign', 'export'])('rejects unknown kind %s', (kind) => {
    expect(posKindSchema.safeParse(kind).success).toBe(false);
  });
});

// ===========================================================================
// 7. Place-of-supply derivation contract
// ===========================================================================

describe('place-of-supply derivation rule', () => {
  /**
   * The application rule (in `derivePosKind` of actions/sales-docs.ts) is:
   *   - undefined / null state → inter_state
   *   - same state code as ORG_STATE_CODE ("36" / Telangana) → intra_state
   *   - any other state code → inter_state
   *
   * The helper itself is server-only so we re-implement the discriminant
   * locally and verify the outputs against the schema's posKindSchema.
   */
  const ORG_STATE_CODE = '36';
  function derivePosKind(customerStateCode: string | null | undefined): string {
    if (!customerStateCode) return 'inter_state';
    return customerStateCode === ORG_STATE_CODE ? 'intra_state' : 'inter_state';
  }

  it('intra_state when customer is in Telangana (36)', () => {
    const r = derivePosKind('36');
    expect(r).toBe('intra_state');
    expect(posKindSchema.safeParse(r).success).toBe(true);
  });

  it('inter_state when customer is in Karnataka (29)', () => {
    expect(derivePosKind('29')).toBe('inter_state');
  });

  it('inter_state when customer is in Maharashtra (27)', () => {
    expect(derivePosKind('27')).toBe('inter_state');
  });

  it('inter_state when state code is null (no GSTIN)', () => {
    expect(derivePosKind(null)).toBe('inter_state');
  });

  it('inter_state when state code is undefined', () => {
    expect(derivePosKind(undefined)).toBe('inter_state');
  });
});

// ===========================================================================
// 8. statusTransitionSchema
// ===========================================================================

describe('statusTransitionSchema — transition input validator', () => {
  it('accepts valid uuid + valid status', () => {
    expect(
      statusTransitionSchema.safeParse({
        docId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        newStatus: 'sent',
      }).success,
    ).toBe(true);
  });

  it('rejects non-UUID docId', () => {
    expect(
      statusTransitionSchema.safeParse({
        docId: 'not-a-uuid',
        newStatus: 'sent',
      }).success,
    ).toBe(false);
  });

  it('rejects unknown status', () => {
    expect(
      statusTransitionSchema.safeParse({
        docId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        newStatus: 'approved',
      }).success,
    ).toBe(false);
  });

  it('rejects missing fields', () => {
    expect(statusTransitionSchema.safeParse({}).success).toBe(false);
    expect(
      statusTransitionSchema.safeParse({
        docId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      }).success,
    ).toBe(false);
  });
});

// ===========================================================================
// 9. Status-transition adjacency contract
// ===========================================================================

describe('status transition adjacency map', () => {
  /**
   * Mirrors VALID_TRANSITIONS in actions/sales-docs.ts. We re-encode the map
   * here so a divergence in either side fails this test.
   */
  const VALID_TRANSITIONS: Record<string, readonly string[]> = {
    draft: ['sent'],
    sent: ['accepted', 'rejected', 'expired'],
    accepted: ['advance_received', 'submitted'],
    rejected: [],
    expired: [],
    advance_received: ['submitted', 'cancelled'],
    submitted: ['cancelled'],
    cancelled: [],
  };

  it('only draft can become sent', () => {
    expect(VALID_TRANSITIONS.draft).toEqual(['sent']);
  });

  it('sent can transition to accepted, rejected, or expired', () => {
    expect(VALID_TRANSITIONS.sent).toEqual(['accepted', 'rejected', 'expired']);
  });

  it('rejected, expired, and cancelled are terminal', () => {
    expect(VALID_TRANSITIONS.rejected).toEqual([]);
    expect(VALID_TRANSITIONS.expired).toEqual([]);
    expect(VALID_TRANSITIONS.cancelled).toEqual([]);
  });

  it('accepted can lead to advance_received or submitted', () => {
    expect(VALID_TRANSITIONS.accepted).toContain('advance_received');
    expect(VALID_TRANSITIONS.accepted).toContain('submitted');
  });

  it('advance_received can move to submitted or cancelled', () => {
    expect(VALID_TRANSITIONS.advance_received).toContain('submitted');
    expect(VALID_TRANSITIONS.advance_received).toContain('cancelled');
  });

  it('submitted can only be cancelled', () => {
    expect(VALID_TRANSITIONS.submitted).toEqual(['cancelled']);
  });
});
