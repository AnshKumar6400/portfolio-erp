# @rapidcircuitry/ui

Shared React component library and brand theme for the Rapid Circuitry / Caropet Technologies internal SaaS platform.

---

## Stack

- React 19, TypeScript 5 strict
- Tailwind CSS v4 (CSS `@theme` variables)
- Radix UI primitives wrapped with `class-variance-authority`
- Lucide React icons
- Biome for lint/format

---

## Install

```bash
pnpm add @rapidcircuitry/ui
```

Peer dependencies (must be present in the consuming app):

```bash
pnpm add react react-dom tailwindcss
```

---

## Setup

### 1. Import global CSS

In your root layout:

```tsx
import '@rapidcircuitry/ui/globals.css';
```

### 2. Wrap with ThemeProvider

```tsx
import { ThemeProvider } from '@rapidcircuitry/ui';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
```

---

## Components

### Business components

Domain-specific components encoding Caropet/RC business rules:

```tsx
import {
  AmountDisplay,      // Formats paise as ₹ with Indian grouping
  AmountInput,        // Rupee input with paise-precision conversion
  ApprovalCTA,        // Approve / Reject button pair with role gating
  CompanyHeader,      // Letterhead header block (name, GSTIN, address)
  DateInput,          // Date picker pre-wired for Indian locale (DD MMM YYYY)
  DocStatusBadge,     // Colour-coded badge for document status
  GSTINInput,         // GSTIN input with live checksum validation
  HSNPicker,          // HSN/SAC typeahead backed by @rapidcircuitry/gst catalog
  Logo,               // RC logo SVG
  MoneyTotalsBlock,   // Taxable + CGST/SGST/IGST + Grand Total summary row
  StateSelect,        // Dropdown of all Indian states/UTs
} from '@rapidcircuitry/ui';
```

### Primitives & layout

Low-level shadcn/ui / Radix wrappers re-exported from `src/primitives/` and `src/layout/`.

---

## Utilities

```typescript
import {
  // Money formatting
  formatPaiseToINR,      // bigint paise → "₹1,18,000.00"
  formatRupeesToINR,     // number rupees → "₹1,18,000.00"
  parseRupeesToPaise,    // "1180.00" → 118000n
  paiseToRupees,         // bigint → number
  rupeesToPaise,         // number → bigint
  amountInWords,         // bigint paise → "Rupees One Lakh Eighteen Thousand Only"

  // Date formatting (Indian locale)
  formatDateInvoice,     // Date → "09 May 2026"
  formatDateShort,       // Date → "09/05/26"
  formatDateTime,        // Date → "09 May 2026, 14:30"
  todayIST,              // → Date (today at midnight IST)
  parseDateInvoice,      // "09 May 2026" → Date
  dueDateLabel,          // (invoiceDate, days) → "Due 23 May 2026 (Net 14)"

  // GSTIN utilities
  formatGSTIN,           // "36AAJCC4328F1ZR" → "36 AAJCC 4328 F 1 Z R"
  isValidGSTIN,          // → boolean
  gstinToStateCode,      // → "36"
  gstinToPAN,            // → "AAJCC4328F"
  isInterState,          // (supplierGstin, buyerGstin) → boolean
  isGSTINChecksumValid,  // → boolean

  // CSS class merging
  cn,                    // clsx + tailwind-merge
} from '@rapidcircuitry/ui';
```

---

## Brand tokens

Primary color derives from `config/company.json → branding.primaryColor` (`#10B981`).
All design tokens are CSS custom properties in `src/theme/globals.css` under the Tailwind v4 `@theme` block.

```typescript
import { brand, typography, radius } from '@rapidcircuitry/ui';

brand.primary     // '#10B981'
brand.secondary   // '#1E293B'
typography.sans   // font-family stack
radius.base       // border-radius base value
```

---

## ThemeProvider

Wraps `next-themes` with RC defaults (system preference, light/dark):

```tsx
import { ThemeProvider, useTheme } from '@rapidcircuitry/ui';

function DarkModeToggle() {
  const { theme, setTheme } = useTheme();
  return <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>Toggle</button>;
}
```

---

## Build & development

```bash
pnpm build        # tsup — ESM to dist/
pnpm dev          # tsup --watch
pnpm test         # vitest run
pnpm test:watch   # vitest
pnpm typecheck    # tsc --noEmit
pnpm lint         # biome check src tests
pnpm lint:fix     # biome check --write src tests
pnpm clean        # rm -rf dist
```

---

## Adding a new component

1. Create the file in `src/business/`, `src/primitives/`, or `src/layout/`.
2. Export it from `src/index.ts`.
3. Run `pnpm build` and verify no type errors.
4. Add a Vitest test in `tests/`.

---

## License

Proprietary. Internal use only — Caropet Technologies Private Limited.
