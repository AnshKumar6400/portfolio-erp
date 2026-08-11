# RAPID CIRCUITRY — Brand System

**Entity:** Caropet Technologies Pvt Ltd
**Trade name:** RAPID CIRCUITRY
**Authored:** 2026-05-09
**Status:** v1 — extracted from live site + logo files; supersedes the placeholder `branding` block in `/config/company.json`.

> **Critical correction.** The current `company.json` records `primaryColor: "#C8102E"` (red). That is wrong. The live wordmark and live site both confirm the brand color is **emerald green** on **black**, not red. The red note was a guess from a low-resolution template wordmark. This document is the canonical replacement.

Sources of truth used while extracting:

- Live HTML head (`https://www.rapidcircuitry.com/`) — captured `<meta name="theme-color" content="#000000"/>` and CSS bundle URLs.
- Compiled CSS bundles — `/_next/static/css/715be398208dca58.css`, `/_next/static/css/f34cf87f582c40c2.css` (~143 KB, the Tailwind/shadcn bundle), `/_next/static/css/d662967bf39a5574.css`, `/_next/static/css/b38cdd31301459a0.css`.
- `https://www.rapidcircuitry.com/manifest.webmanifest` — `theme_color: "#000000"`, `background_color: "#000000"`.
- Self-hosted font preload — `<link rel="preload" href="/fonts/mokoto.regular.woff2" as="font" type="font/woff2">` and `@font-face { font-family: Mokoto; src: url(/fonts/mokoto.regular.woff2) format("woff2"); font-display: swap }`.
- Logo files — `/Users/adityachilka/Documents/Design-Assets/RAPID_CIRCUITRY-removebg-preview.png` and `/Users/adityachilka/Documents/Design-Assets/RAPID CIRCUITRY.png` (both render "RAPID" in near-black + "CIRCUITRY" in emerald green on transparent ground).

---

## 1 · Color system (live site, exact hex)

The site is a Next.js app on shadcn-style tokens. The neutral chrome is grayscale (light mode = white/zinc, dark mode = near-black/zinc). The single accent that is unambiguously *brand* is the green half of the wordmark, which lines up with Tailwind/Radix **emerald-500 (`#10b981`)** — that exact value appears in the compiled CSS, and adjacent emerald shades (`#34d399`, `#059669`, `#047857`, `#d1fae5`) are also pre-tokenised in the bundle, so the brand operates on the full emerald scale, not a single hand-picked hex.

| Role | Hex | Source |
|---|---|---|
| Primary brand (accent) | **`#10B981`** (emerald-500) | Logo green channel (sampled), `--emerald-500` in `f34cf87f582c40c2.css`, theme accent on live site |
| Primary brand hover/dark | **`#059669`** (emerald-600) | `--emerald-600` in CSS bundle |
| Brand wordmark mark | **`#000000`** | Logo black channel; `<meta name="theme-color" content="#000000">`; manifest `theme_color` and `background_color` |
| Background (light) | **`#FFFFFF`** | shadcn `--background: 0 0% 100%` → `hsl(0 0% 100%)` = `#FFFFFF` (extracted line in `f34cf87f582c40c2.css`) |
| Background (dark) | **`#0A0A0A`** | shadcn `.dark { --background: 0 0% 3.9% }` → `hsl(0 0% 3.9%)` ≈ `#0A0A0A` |
| Text — heading (light) | **`#0A0A0A`** | shadcn `--foreground: 0 0% 3.9%` |
| Text — body (light) | **`#374151`** (zinc/gray-700) | Most-frequent body hex in CSS bundle |
| Text — muted (light) | **`#737373`** | `--muted-foreground: 0 0% 45.1%` |
| Text — heading (dark) | **`#FAFAFA`** | `.dark --foreground: 0 0% 98%` |
| Text — body (dark) | **`#D1D5DB`** (gray-300) | Most-frequent on-dark body hex |
| Text — muted (dark) | **`#A3A3A3`** | `.dark --muted-foreground: 0 0% 63.9%` |
| Border (light) | **`#E5E7EB`** | Tailwind preflight `border: 0 solid #e5e7eb`, also `--border: 0 0% 89.8%` ≈ `#E5E5E5` |
| Border (dark) | **`#262626`** | `.dark --border: 0 0% 14.9%` |
| Success | **`#22C55E`** (green-500) | `--green-500` in bundle |
| Warning | **`#F59E0B`** (amber-500) | derived; bundle ships full amber scale |
| Danger / destructive | **`#EF4444`** (red-500) | shadcn `--destructive: 0 84.2% 60.2%` → `hsl(0, 84.2%, 60.2%)` ≈ `#EF4444` |
| Info | **`#3B82F6`** (blue-500) | `--accent-primary: #3b82f6` in `d662967bf39a5574.css` |

**Resolution:** Brand primary is `#10B981` (emerald-500). The mark *itself* is rendered in `#000000` paired with `#10B981`. Use emerald for hyperlinks, CTA fills, key metric callouts, document-type ribbons; use black for the wordmark glyphs and high-contrast headings.

---

## 2 · Typography

| Slot | Face | Weights | Source / fallback |
|---|---|---|---|
| Display / wordmark | **Mokoto** (custom, self-hosted) | Regular only (the only weight shipped) | `@font-face { font-family: Mokoto; src: url(/fonts/mokoto.regular.woff2) }`, used as `font-family: Mokoto, sans-serif` on the live site |
| Headings (UI + PDF) | **Inter** | 400 / 500 / 600 / 700 / 800 | `font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, ... sans-serif` in `d662967bf39a5574.css` |
| Body (UI + PDF) | **Inter** | 400 / 500 | same stack |
| Mono (code, IRN, GSTIN, document IDs) | **JetBrains Mono** *recommended new addition* | 400 / 500 | live site uses Tailwind default `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, ...`; for PDF parity choose JetBrains Mono via `https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&display=swap` |

**PDF / WeasyPrint stack.** Mokoto is *not* a Google Font; ship the same `mokoto.regular.woff2` from `/Users/adityachilka/Documents/Design-Assets/` (or pull from the live site) into `apps/pdf-svc/fonts/` and `@font-face` it identically. For Inter, embed Inter via the npm package `@fontsource/inter` (offline, deterministic) rather than the Google Fonts CDN — WeasyPrint is happier with on-disk TTF/woff2. Google Fonts URL is still useful for the web app:

```
https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap
```

**Fallback ladder.** If Mokoto is unavailable for any surface (e.g., email signature on a client device), fall back in this order: `Mokoto → "Plus Jakarta Sans" → Inter → system-ui → sans-serif`. Plus Jakarta Sans was shortlisted in the original plan and gives a nearer geometric-rounded feel than Inter alone.

---

## 3 · Logo system

The canonical mark is the wordmark **R A P I D C I R C U I T R Y** in two color zones — "RAPID" in pure black, "CIRCUITRY" in emerald green — set in Mokoto Regular with wide letter spacing. There is no separate icon mark; the wordmark *is* the mark.

| Rule | Value |
|---|---|
| Primary file (transparent bg, light surfaces) | `/Users/adityachilka/Documents/Design-Assets/RAPID_CIRCUITRY-removebg-preview.png` (square crop) |
| Hi-res file | `/Users/adityachilka/Documents/Design-Assets/RAPID CIRCUITRY.png` (wide format, ~10× wider than tall) |
| On dark backgrounds | Recolor "RAPID" to `#FFFFFF`; keep "CIRCUITRY" in `#10B981` (emerald-500). Do **not** ship the existing PNG — its black "RAPID" disappears on dark. Generate a `RAPID_CIRCUITRY-on-dark.png/svg` variant. |
| Single-color fallback | All-black (`#000000`) for fax, B/W laser, single-tone embossing. All-emerald-700 (`#047857`) is acceptable on white; never all-emerald-300 — fails contrast. |
| Minimum print size | 28 mm wide on paper (letterhead, invoice header). Below that, the inner counters of "I" and "R" close up. |
| Minimum digital size | 96 px wide at 1× density. Use SVG above 200 px width to avoid edge softening. |
| Clear space | Padding ≥ height of one capital letter on all four sides; no other graphic, line, or text inside that zone. |
| Do not | stretch non-uniformly · re-tint emerald to a different green · place over a busy photo · add drop shadows · italicise · re-letterspace. |

**Action item.** The PNGs are raster only. Vectorise once (run a single trace pass in Illustrator or Figma) and save as `logo-light.svg`, `logo-dark.svg`, `logo-mono.svg` under `/packages/ui/assets/brand/` — invoice PDFs, favicons, social cards, and OG images all consume the SVG, not the PNG.

---

## 4 · Tailwind v4 `@theme` config (drop into `apps/web/app/globals.css`)

```css
@import "tailwindcss";

@theme {
  /* Brand */
  --color-brand-50:  #ECFDF5;
  --color-brand-100: #D1FAE5;
  --color-brand-200: #A7F3D0;
  --color-brand-300: #6EE7B7;
  --color-brand-400: #34D399;
  --color-brand-500: #10B981; /* primary */
  --color-brand-600: #059669;
  --color-brand-700: #047857;
  --color-brand-800: #065F46;
  --color-brand-900: #064E3B;
  --color-brand-950: #022C22;

  /* Ink (the black-side of the wordmark + neutrals) */
  --color-ink-0:   #FFFFFF;
  --color-ink-50:  #FAFAFA;
  --color-ink-100: #F4F4F5;
  --color-ink-200: #E4E4E7;
  --color-ink-300: #D4D4D8;
  --color-ink-400: #A1A1AA;
  --color-ink-500: #71717A;
  --color-ink-600: #52525B;
  --color-ink-700: #3F3F46;
  --color-ink-800: #27272A;
  --color-ink-900: #18181B;
  --color-ink-950: #0A0A0A;

  /* Semantic */
  --color-success: #22C55E;
  --color-warning: #F59E0B;
  --color-danger:  #EF4444;
  --color-info:    #3B82F6;

  /* Typography */
  --font-display: "Mokoto", "Plus Jakarta Sans", Inter, system-ui, sans-serif;
  --font-sans: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

  /* Radii */
  --radius-xs: 2px;
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-xl: 16px;
  --radius-2xl: 24px;

  /* Shadows */
  --shadow-xs: 0 1px 2px 0 rgb(0 0 0 / 0.04);
  --shadow-sm: 0 1px 3px 0 rgb(0 0 0 / 0.08), 0 1px 2px -1px rgb(0 0 0 / 0.06);
  --shadow-md: 0 4px 6px -1px rgb(0 0 0 / 0.10), 0 2px 4px -2px rgb(0 0 0 / 0.08);
  --shadow-lg: 0 10px 15px -3px rgb(0 0 0 / 0.10), 0 4px 6px -4px rgb(0 0 0 / 0.08);
  --shadow-glow: 0 0 0 4px rgb(16 185 129 / 0.18);
}
```

---

## 5 · CSS variables for `pdf-svc` letterhead templates

Drop these into the `<style>` block of every WeasyPrint template (or a shared `pdf-base.css`). Keys are role-based so swapping themes or rebranding is one diff.

```css
:root {
  --rc-brand:        #10B981;
  --rc-brand-strong: #047857;
  --rc-brand-soft:   #D1FAE5;

  --rc-ink:          #0A0A0A;
  --rc-ink-strong:   #000000;
  --rc-ink-muted:    #52525B;
  --rc-ink-subtle:   #71717A;

  --rc-bg:           #FFFFFF;
  --rc-surface:      #FAFAFA;
  --rc-border:       #E5E7EB;
  --rc-border-soft:  #F4F4F5;

  --rc-success: #22C55E;
  --rc-warning: #F59E0B;
  --rc-danger:  #EF4444;

  --rc-font-display: "Mokoto", "Plus Jakarta Sans", Inter, sans-serif;
  --rc-font-sans:    Inter, system-ui, sans-serif;
  --rc-font-mono:    "JetBrains Mono", ui-monospace, monospace;

  --rc-radius: 4px;
  --rc-rule:   1px solid var(--rc-border);
}

[data-theme="dark"] {
  --rc-brand:        #34D399;
  --rc-brand-strong: #10B981;
  --rc-brand-soft:   #064E3B;

  --rc-ink:          #FAFAFA;
  --rc-ink-strong:   #FFFFFF;
  --rc-ink-muted:    #A3A3A3;
  --rc-ink-subtle:   #737373;

  --rc-bg:           #0A0A0A;
  --rc-surface:      #18181B;
  --rc-border:       #262626;
  --rc-border-soft:  #18181B;
}
```

Invoice PDFs default to light theme. The dark theme is reserved for the web preview (when the CEO opens an invoice in dark-mode dashboard) and for a future dark-letterhead variant if Caropet ever ships printed reports on darker stock.

---

## 6 · Recommended palette extension (semantic 50–950 scales)

| Scale | 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **brand** (emerald) | `#ECFDF5` | `#D1FAE5` | `#A7F3D0` | `#6EE7B7` | `#34D399` | `#10B981` | `#059669` | `#047857` | `#065F46` | `#064E3B` | `#022C22` |
| **ink** (zinc) | `#FAFAFA` | `#F4F4F5` | `#E4E4E7` | `#D4D4D8` | `#A1A1AA` | `#71717A` | `#52525B` | `#3F3F46` | `#27272A` | `#18181B` | `#0A0A0A` |
| **success** (green) | `#F0FDF4` | `#DCFCE7` | `#BBF7D0` | `#86EFAC` | `#4ADE80` | `#22C55E` | `#16A34A` | `#15803D` | `#166534` | `#14532D` | `#052E16` |
| **warning** (amber) | `#FFFBEB` | `#FEF3C7` | `#FDE68A` | `#FCD34D` | `#FBBF24` | `#F59E0B` | `#D97706` | `#B45309` | `#92400E` | `#78350F` | `#451A03` |
| **danger** (red) | `#FEF2F2` | `#FEE2E2` | `#FECACA` | `#FCA5A5` | `#F87171` | `#EF4444` | `#DC2626` | `#B91C1C` | `#991B1B` | `#7F1D1D` | `#450A0A` |
| **info** (blue) | `#EFF6FF` | `#DBEAFE` | `#BFDBFE` | `#93C5FD` | `#60A5FA` | `#3B82F6` | `#2563EB` | `#1D4ED8` | `#1E40AF` | `#1E3A8A` | `#172554` |

Surface roles: `surface = ink-50`, `surface-muted = ink-100`, `border = ink-200`, `border-strong = ink-300`. All values were already present in the live CSS bundle — these are not invented.

---

## 7 · Type scale

| Token | Size | Line height | Suggested weight | Use |
|---|---|---|---|---|
| `text-xs` | 12 px / 0.75 rem | 16 px / 1.33 | 400 | invoice fine print, footers |
| `text-sm` | 14 px / 0.875 rem | 20 px / 1.43 | 400 | table cells, labels |
| `text-base` | 16 px / 1 rem | 24 px / 1.5 | 400 | body |
| `text-lg` | 18 px / 1.125 rem | 28 px / 1.55 | 500 | sub-headings |
| `text-xl` | 20 px / 1.25 rem | 28 px / 1.4 | 600 | small section titles |
| `text-2xl` | 24 px / 1.5 rem | 32 px / 1.33 | 700 | document type ribbon |
| `text-3xl` | 30 px / 1.875 rem | 36 px / 1.2 | 700 | section heroes |
| `text-4xl` | 36 px / 2.25 rem | 40 px / 1.11 | 700 | dashboard KPI value |
| `text-5xl` | 48 px / 3 rem | 48 px / 1 | 800 | landing hero |

Mokoto is used **only** at `text-2xl+` and only in display contexts (wordmark, document ribbon, hero numerals). Inter handles everything from `text-xs` to `text-3xl`.

---

## 8 · Spacing, radius, shadow tokens

**Spacing (Tailwind base = 4 px):** `0 · 1(4px) · 2(8) · 3(12) · 4(16) · 6(24) · 8(32) · 10(40) · 12(48) · 16(64) · 24(96)`. Invoice templates standardise on **24 px** outer page padding (PDF) and **16 px / 24 px** between section blocks.

**Radius:** `xs 2 · sm 4 · md 8 · lg 12 · xl 16 · 2xl 24 · full 9999`. PDF surfaces use `sm (4px)` only — sharper documents print better. Web surfaces use `md` for cards, `lg` for modals, `full` for badges.

**Shadow:** `xs · sm · md · lg · glow` (defined under `@theme` in §4). PDF templates use **no shadows** — print never reproduces them faithfully. Web uses `sm` for resting cards, `md` on hover, `glow` for the brand-coloured ring around primary buttons and selected rows.

---

## 9 · Brand voice

Read across `/`, `/about`, `/llms.txt`, `/llms-full.txt`, the live site copy is **technical-credible, metric-led, dispassionate**. It reads like a senior EE writing — not a marketer. Specific tells:

- Hard numbers, not adjectives. *"500+ projects since 2004 with a 99.8% first-pass success rate"*, *"75% faster time-to-market"*, *"high-speed digital design (up to 25 Gbps)"*.
- Spec-sheet vocabulary. *"SoC integration"*, *"sensor fusion"*, *"RTOS, BSP, OTA, secure boot"*, *"AUTOSAR, ADAS"*, *"ISO 13485, ISO 26262"*.
- No exclamation marks, no marketing hyperbole, no "amazing"/"world-class" filler. The hero verb is *"Transform complex electronic challenges into elegant, efficient solutions"* — restrained.
- B2B, India-anchored, exporting globally. Service regions list *"India, United States, United Kingdom, Germany, Australia"*.

**Implication for invoice copy:** keep it equally restrained. Headers state document type and sequence. Footer is the existing notice (*"This is a computer-generated document and does not require a physical signature."*). Avoid emoji, exclamation marks, or coloured "thank you" banners. The only colour on the page is the emerald accent rule, the document-type ribbon fill, and the brand wordmark.

---

## 10 · Inconsistencies between the live site and existing invoice templates

| # | Inconsistency | Existing template / config | Live brand | Resolution |
|---|---|---|---|---|
| 1 | **Primary colour is wrong in `company.json`** | `branding.primaryColor: "#C8102E"` (red) | Black + emerald `#10B981` | Update `company.json` to `primaryColor: "#10B981"`, add `accentColor: "#000000"`. Keep an `_legacyPrimaryColor` field if any old PDFs need to round-trip. |
| 2 | **Wordmark in template is text, not logo** | `RC_Tax_Invoice_Template.pdf` and `RC_Proforma_Invoice_Template.pdf` render the brand as plain bold red sans-serif text | Live wordmark is Mokoto, two-tone (black + emerald) | Replace text wordmark with the SVG vectorised from `RAPID CIRCUITRY.png`. Embed Mokoto in the PDF font dictionary as a fallback for any text rendering. |
| 3 | **Font is "generic sans-serif"** | `branding.fontFamily: "Inter, system-ui, sans-serif"` with `_fontNote` admitting genericness | Live: Mokoto for display, Inter for body | Keep Inter for body in PDFs; introduce Mokoto for headers/wordmark only. Update `branding.displayFontFamily` and `branding.bodyFontFamily` as separate keys. |
| 4 | **Subtitle wording** | `branding.subtitleText: "Caropet Technologies Private Limited"` | Live `og:image:alt`: *"Rapid Circuitry — Advanced Product Engineering"* | Show "Caropet Technologies Pvt Ltd" on legal/financial documents (it is the *legal entity*) and "RAPID CIRCUITRY" wordmark on top. Do not change the subtitle on invoices — invoices need the legal name for GST validity. |
| 5 | **Theme colour for any web-shell that emits docs** | Not specified | `<meta name="theme-color" content="#000000">`, `manifest theme_color: "#000000"` | When the SaaS web app eventually renders an invoice preview pane, the chrome stays black. The *document body* stays white with emerald accents. Two distinct colour worlds, one brand. |
| 6 | **Currency symbol rendering** | Spec says `currencySymbol: "₹"` | Inter ships ₹ at all weights | No action; Inter handles ₹ glyph cleanly across PDF + web. |

Canonical resolution: produce a one-time PR that (a) swaps `primaryColor` in `company.json` to `#10B981`, (b) adds the new `branding.colors`, `branding.fonts`, `branding.logo` blocks mirroring §1 and §2 of this document, (c) commits a vectorised SVG of the logo to `/packages/ui/assets/brand/`, and (d) regenerates the three letterhead mockups in week 1 against this canonical brand instead of the red placeholder.

---

**End of brand system v1.** Next step: feed §4, §5, §6, §7 into the letterhead designer agent in week 1 of Sprint 0; feed §10 into the next `company.json` patch.
