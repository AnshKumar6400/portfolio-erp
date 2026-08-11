# @rapidcircuitry/company-config

Type-safe accessors for the Caropet / RAPID CIRCUITRY company configuration.
Implements a **file-as-default + DB-override** pattern so entity data (GSTIN,
PAN, bank details, document series) can be updated without a code deploy.

---

## Install

```bash
pnpm add @rapidcircuitry/company-config zod
```

---

## Quick start

```typescript
import { loadFromFile, getGSTIN, nextSequence } from '@rapidcircuitry/company-config';

const config = loadFromFile('/config/company.json');
console.log(getGSTIN(config));                       // "36AAJCC4328F1ZR"
console.log(nextSequence(config, 'taxInvoice', 1));  // "RC/2026-27/0001"
```

---

## Config source modes

Controlled by the `COMPANY_CONFIG_SOURCE` environment variable:

| Value | Behaviour |
|-------|-----------|
| `file` | Load only from the JSON file at `COMPANY_CONFIG_PATH` |
| `db` | Load only from DB overrides (`app_company_settings` table) |
| `hybrid` *(default)* | JSON file as base, DB rows as overrides — deep-merged |

```typescript
import { loadFromFile, loadFromObject, loadFromEnv } from '@rapidcircuitry/company-config';

const config = loadFromFile('/config/company.json');  // explicit file
const config = loadFromObject(dbRow);                 // from plain object (validates)
const config = await loadFromEnv();                   // auto-selects source from env
```

---

## API reference

### Loaders

```typescript
loadFromFile(filePath: string): CompanyConfig
loadFromObject(data: unknown): CompanyConfig        // validates + strips unknown keys
loadFromEnv(): Promise<CompanyConfig>               // reads COMPANY_CONFIG_SOURCE
```

### Accessors

```typescript
getLegalEntity(config)              // → LegalEntity
getGSTIN(config)                    // → "36AAJCC4328F1ZR"
getGst(config)                      // → GstConfig
getBank(config)                     // → BankAccount (primary)
getDefaultSAC(config)               // → SAC code for IT/consulting services
getDocSeries(config, docType)       // → DocumentSeriesEntry | throws UnknownDocTypeError
nextSequence(config, docType, seq)  // → "RC/2026-27/0001"
listDocTypes(config)                // → DocType[]
```

Supported `docType` values:

```
taxInvoice | proformaInvoice | quotation | purchaseOrder
deliveryChallan | creditNote | debitNote | receipt | exportInvoice
```

### Formatters

```typescript
formatGSTIN(gstin)
// → "36 AAJCC 4328 F 1 Z R"

formatBankAccount(bank)
// → "Kotak Mahindra Bank — A/c xxxxxx1234 | IFSC KKBK0000123 | Current"

formatRegisteredAddressMultiline(config)
// → ["Line 1", "City – 500004", "Telangana, India"]

formatRegisteredAddressOneLine(config)
// → "Line 1, City – 500004, Telangana"

formatLetterheadHeader(config)
// → { name, tradeName, gstin, address, pan, cin }
```

### Fiscal year utilities

```typescript
fyOf(new Date('2026-04-01'))    // '2026-27'
fyOf(new Date('2026-03-31'))    // '2025-26'
currentFy()                     // FY string for today
isInFy('2026-27', someDate)     // boolean
fyDateRange('2026-27')          // { from: Date, to: Date }
fyToString(fyObj)               // '2026-27'
```

Indian fiscal year starts **April 1**.

### Overrides (hybrid mode)

```typescript
import { mergeOverrides } from '@rapidcircuitry/company-config';

const merged = mergeOverrides(baseFromFile, dbOverrideRow);
// Deep-merges DB values onto file config; unknown keys stripped
```

### Schemas

```typescript
import { CompanyConfigSchema, StrictCompanyConfigSchema } from '@rapidcircuitry/company-config';

CompanyConfigSchema.safeParse(raw)        // permissive — strips unknown keys (used on load)
StrictCompanyConfigSchema.safeParse(raw)  // strict — no unknown keys (use for writes)
```

### Errors

```typescript
import {
  CompanyConfigError,    // base class
  ConfigNotFoundError,   // file or DB row missing
  ConfigValidationError, // Zod parse failed
  InvalidGstinError,     // GSTIN format/checksum wrong
  UnknownDocTypeError,   // docType not in config.documentSeries
  InvalidStateCodeError, // state code not in INDIAN_STATE_CODES
} from '@rapidcircuitry/company-config';
```

All loaders throw typed errors — use `instanceof` checks in catch blocks.

### State code constants

```typescript
import { INDIAN_STATE_CODES, validateStateCode, mapStateCodeToName } from '@rapidcircuitry/company-config';

validateStateCode('36')     // true
mapStateCodeToName('36')    // 'Telangana'
INDIAN_STATE_CODES          // Record<string, string> — all 37 states/UTs
```

### Test helper

```typescript
import { defineCompany } from '@rapidcircuitry/company-config';

// Zero runtime cost in production; provides sensible typed defaults for tests
const testConfig = defineCompany({ legalEntity: { name: 'Test Co' } });
```

---

## Key types

```typescript
interface CompanyConfig {
  legalEntity: LegalEntity;         // name, tradeName, CIN, PAN, incorporationState
  registeredAddress: RegisteredAddress;
  gst: GstConfig;                   // gstin, returns schedule, cess config
  banking: { primary: BankAccount; others: BankAccount[] };
  documentSeries: Record<DocType, DocumentSeriesEntry>;
  businessUnits: BusinessUnit[];    // DESIGN | EMS | CONSULTING
  branding: Branding;               // primaryColor, logo paths
  fiscalPolicy: FiscalPolicy;       // fyStart: April, currency: INR
}

interface DocumentSeriesEntry {
  prefix: string;    // e.g. "RC"
  current: string;   // e.g. "2026-27"
  nextSeq: number;   // e.g. 42
  padding: number;   // e.g. 4  →  "0042"
}

type DocType =
  | 'taxInvoice' | 'proformaInvoice' | 'quotation' | 'purchaseOrder'
  | 'deliveryChallan' | 'creditNote' | 'debitNote' | 'receipt' | 'exportInvoice';

type FyString = `${number}-${number}`;  // branded, e.g. '2026-27'
```

---

## Updating company data

`/config/company.json` is gitignored. `/config/company.example.json` is the committed, redacted version.

To update (new bank account, address change, GSTIN rollover):
1. Edit `/config/company.json` directly.
2. If adding new fields, update `src/schema.ts` and rebuild the package.
3. Mirror the structural change in `company.example.json` with placeholder values.

---

## Build & development

```bash
pnpm build        # tsup — ESM + CJS to dist/
pnpm dev          # tsup --watch
pnpm test         # vitest run
pnpm test:watch   # vitest
pnpm typecheck    # tsc --noEmit
pnpm lint         # biome check src tests
pnpm clean        # rm -rf dist
```

---

## License

Proprietary. Internal use only — Caropet Technologies Private Limited.
