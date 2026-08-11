# @rapidcircuitry/gst

Indian GST utilities — pure TypeScript library, single runtime dependency
(`zod`). Built for Caropet x RAPID CIRCUITRY internal accounting; safe to
reuse across other Indian SMB systems.

All public APIs return discriminated-union `Result<T, E>` values. The library
**never throws on user-supplied input**. Currency is internally `bigint` paise
to prevent float drift.

## Install

```sh
pnpm add @rapidcircuitry/gst zod
```

## Subpaths

```ts
// pulls everything
import { validateGstin, computeTax, amountInWordsFromPaise } from '@rapidcircuitry/gst';

// or import per concern (better tree-shaking)
import { validateGstin } from '@rapidcircuitry/gst/gstin';
import { placeOfSupply } from '@rapidcircuitry/gst/pos';
import { computeTax } from '@rapidcircuitry/gst/tax-calc';
import { buildIrnPayload } from '@rapidcircuitry/gst/e-invoice';
```

## API

### GSTIN — `@rapidcircuitry/gst/gstin`

```ts
validateGstin(input: string): GstinValidation
```

Returns `{ valid: true, parts }` or `{ valid: false, error: GstinError, message }`.
Detects: empty, wrong length, invalid format, invalid state code, invalid PAN
segment, invalid entity char, invalid default char, bad checksum.

```ts
const r = validateGstin('36AAJCC4328F1ZR');
if (r.valid) {
  // r.parts: { full, stateCode, pan, entity, default, checksum }
}
```

Other helpers:

- `parseGstin(s)` — Result wrapper
- `getStateCode(s)` / `getPan(s)` — `null` on invalid
- `computeChecksum(first14)` / `verifyChecksum(gstin)`
- `generateMockGstin(stateCode?, pan?, entity?)` — tests only

### State codes — `@rapidcircuitry/gst/state`

```ts
stateCodeToName('36') // 'Telangana'
nameToStateCode('Telangana') // '36'
isUnionTerritory('07') // true (Delhi)
isValidStateCode('99') // false
listStates() // all states/UTs (excludes 96/97 specials)
```

### Place of Supply — `@rapidcircuitry/gst/pos`

```ts
placeOfSupply({
  supplierGstin: '36AAJCC4328F1ZR',
  customerGstin: null,        // null = unregistered B2C
  billToState: '36',
  shipToState: '29',
  isService: false,
  exportType: null,           // 'WITH_LUT' | 'WITH_IGST' | 'SEZ_*' | 'DEEMED_EXPORT'
  lutEnabled: false,
})
// -> Result<{ pos: '29', taxType: 'IGST', reason: 'inter-state ...' }>
```

`taxType` is one of:

- `CGST_SGST` — intra-state non-UT
- `CGST_UTGST` — intra-UT
- `IGST` — inter-state
- `ZERO_RATED` — export under LUT or SEZ supply under LUT
- `EXPORT_WITH_IGST` — export with IGST (refund route)
- `NIL_RATED`

### HSN/SAC catalog — `@rapidcircuitry/gst/hsn-sac`

```ts
lookupByCode('85340000') // CatalogEntry | null
defaultRateForCode('998314') // 18
searchCatalog('PCB')
validateCode('85340000', 'auto') // 'HSN' | 'SAC' inferred
disclosureForAato('85340000', aatoInCrores) // 4-digit if <5cr, else 6-digit
```

The catalog includes the codes Caropet uses day-to-day:

| Code      | Kind | Rate    | Description           |
|-----------|------|---------|-----------------------|
| 85340000  | HSN  | 18%     | PCB bare board        |
| 85371000  | HSN  | 18%     | PCBA — control panels |
| 8542xxxx  | HSN  | 18%     | ICs, microcontrollers |
| 8541xxxx  | HSN  | 12-18%  | Diodes, LEDs          |
| 998314    | SAC  | 18%     | IT design / consulting|
| 998739    | SAC  | 18%     | Manufacturing support |

Extend per item-master if you need codes outside the curated set.

### Tax compute — `@rapidcircuitry/gst/tax-calc`

```ts
const r = computeTax({
  supplierGstin: '36AAJCC4328F1ZR',
  billToState: '36',
  shipToState: '36',
  isService: false,
  lineItems: [
    {
      id: 'L1',
      hsnSac: '85340000',
      unitPriceInPaise: 100000n, // Rs 1000.00
      gstRatePercent: 18,
    },
  ],
});

if (r.ok) {
  // r.value.cgstInPaise === 9000n   // Rs 90
  // r.value.sgstInPaise === 9000n   // Rs 90
  // r.value.totalInPaise === 118000n // Rs 1180
  // r.value.taxBreakup is per-line
}
```

Rounding: per-line splits use banker's (round-half-to-even); the SGST line
absorbs any odd paisa to keep totals exact.

### Invoice numbering — `@rapidcircuitry/gst/invoice-numbering`

```ts
nextInvoiceNumber({ prefix: 'RC', currentFy: '2026-27', currentSeq: 41, padding: 4 })
// -> { full: 'RC/2026-27/0042', prefix: 'RC', fy: '2026-27', seq: 42, padded: '0042' }

parseInvoiceNumber('RC/2026-27/0042')
fyForDate('2026-04-01') // '2026-27'
nextFy('2026-27')       // '2027-28'
resetForNewFy(lastFy, asOfIsoDate)
```

Enforces CGST Rule 46(b) — total length capped at 16 chars.

### E-invoice (NIC IRP v1.1) — `@rapidcircuitry/gst/e-invoice`

```ts
buildIrnPayload({
  doc: { type: 'INV', number: 'RC/2026-27/0001', dateIso: '2026-05-09' },
  seller: {/* PartyDetails */},
  buyer: {/* PartyDetails */},
  items: [{ serial, description, hsnCode, isService, unitPriceInPaise, taxLine }],
  taxResult,
  supplyType: 'B2B',
  exportDetails: { currency: 'USD', countryCode: 'US', refundClaim: true },
})
// -> Result<IrpPayload> with NIC's PascalCase keys (Version, TranDtls, ...)

parseSignedQr(jwt) // decode the SignedQRCode JWT (no signature verify)
buildCancelPayload({ irn, reason: '1', remarks: '...' })
```

`IrpPayloadSchema`, `CancelPayloadSchema` are exported Zod schemas for
consumer reuse.

### E-way bill — `@rapidcircuitry/gst/e-way`

```ts
buildEwayPayload({ /* nic eway fields */, vehicle: 'REGULAR' })
computeValidityDays(distanceKm, 'REGULAR' | 'ODC') // ceil(km/200) or ceil(km/20)
```

### TDS — `@rapidcircuitry/gst/tds`

```ts
computeTds({
  section: '194C',
  paymentAmount: 50000,
  aggregatePaidThisFy: 0,
  deducteeKind: 'INDIVIDUAL_HUF',  // or 'OTHER' | 'NRI'
  panAvailable: true,
  hasLowerDeductionCert: false,
})
// -> { tdsAmount, netPayable, rateApplied, sectionApplied, rationale, thresholdHit }
```

Sections supported: 194C, 194J, 194Q, 194I, 194H, 194O. Applies s.206AA (PAN
missing -> 20% floor) and s.197 (lower-deduction certificate override).

### MSME 45-day clock — `@rapidcircuitry/gst/msme`

```ts
computeMsmePaymentClock({
  acceptanceDateIso: '2026-04-01',
  agreedDays: 30,         // capped at 45 by law
  asOfIso: '2026-05-09',
  invoiceAmount: 100000,
  bankRatePercent: 6.5,
})
// -> { dueDateIso, daysOverdue, isOverdue, disallowanceTriggered, interestAccrued, rationale }
```

`disallowanceTriggered=true` means s.43B(h) of the Income-tax Act will
disallow the expense in current FY until paid.

### Amount in words — `@rapidcircuitry/gst/amount-in-words`

```ts
amountInWordsFromPaise(32505050n)
// 'Rupees Three Lakh Twenty-Five Thousand Fifty and Fifty Paise Only'

amountInWordsFromRupees(1234.56)
// Result with 'Rupees One Thousand Two Hundred Thirty-Four and Fifty-Six Paise Only'
```

Uses Lakh/Crore notation per Indian convention; "Paise Only" suffix when
fractional component > 0.

### Money utilities — `@rapidcircuitry/gst/utils`

```ts
import { fromRupees, formatINR, mulRate } from '@rapidcircuitry/gst/utils';

const m = fromRupees(1234.56); // bigint paise internally
formatINR(m)                    // formatted with Rs symbol and Indian grouping
mulRate(m, 18)                  // 18% of m, banker's-rounded
```

All Money math returns *new* values — types are immutable by construction.

## Design principles

- **Never throw on user input.** Every public function returns either a
  discriminated `Result` or a `{ valid, error }` shape.
- **Currency as bigint paise.** No floats anywhere in the price/tax pipeline.
- **Branded types.** `Money`, `Gstin`, `StateCode` etc. prevent accidental
  mixing at the type level.
- **Zod at every boundary.** External payload schemas (NIC IRP, NIC EWB) are
  Zod and exported for downstream reuse.
- **Pure library.** Zero runtime deps beyond `zod`. No file-system, no
  network, no globals.

## Build & development

```bash
pnpm build          # tsup — ESM + CJS to dist/
pnpm dev            # tsup --watch
pnpm test           # vitest run
pnpm test:watch     # vitest
pnpm typecheck      # tsc --noEmit
pnpm lint           # biome check src tests
pnpm clean          # rm -rf dist
```

## Test coverage

```bash
pnpm --filter @rapidcircuitry/gst test:coverage
```

Target 80%+; currently shoots for 100% on the GSTIN, POS, tax-calc, TDS,
amount-in-words and invoice-numbering modules.

## Compliance notes (FY 2026-27)

- HSN/SAC defaultRate is the **headline** rate; sectoral notifications can
  override. Always cross-check item master.
- TDS rates and thresholds verified as of **2026-05-09**. Re-verify before
  every Finance Bill cycle.
- E-invoice IRN is mandatory for B2B once Caropet AATO crosses Rs 5 cr.
- E-way bill threshold is Rs 50k inter-state (most states; verify for
  intra-state thresholds).
- MSME 45-day rule comes from MSMED Act s.15-16; s.43B(h) disallowance is
  Income-tax Act, FY 2024-25 onwards.

## License

Internal use within Caropet Technologies Pvt Ltd. External licensing is
TBD pending productization.
