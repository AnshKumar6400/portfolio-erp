/**
 * Brand design tokens derived from /config/company.json → branding.
 * Primary source of truth: company.json. These constants mirror that file
 * so TypeScript consumers get autocompletion without runtime JSON parsing.
 *
 * If company.json changes, update these values to match.
 */

export const brand = {
  /** Rapid Circuitry red — from company.json branding.primaryColor */
  primary: '#10B981',
  /** Near-black for body text and wordmark subtitle */
  secondary: '#1A1A1A',
  /** Lighter red tint — used for hover/focus rings */
  primaryLight: '#E8304A',
  /** Deep red — pressed state */
  primaryDark: '#A00C24',
  /** Accent gold — invoices, financial highlights */
  accent: '#D4A017',
  /** Surface white for cards on light backgrounds */
  surface: '#FFFFFF',
  /** Muted surface — table striping, sidebar bg */
  surfaceMuted: '#F5F5F5',
  /** Border default */
  border: '#E2E2E2',
  /** Success green (GST validation pass, paid status) */
  success: '#16A34A',
  /** Warning amber (overdue, LUT expiry) */
  warning: '#D97706',
  /** Destructive red (cancelled, rejected) */
  destructive: '#DC2626',
  /** Info blue (draft, submitted) */
  info: '#2563EB',
} as const;

export type BrandToken = keyof typeof brand;

/** Typography tokens */
export const typography = {
  fontFamily: 'Inter, system-ui, sans-serif',
  fontFamilyMono: 'JetBrains Mono, ui-monospace, monospace',
} as const;

/** Border radius tokens */
export const radius = {
  sm: '0.25rem',
  md: '0.375rem',
  lg: '0.5rem',
  xl: '0.75rem',
  full: '9999px',
} as const;
