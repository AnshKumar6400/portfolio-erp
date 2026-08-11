/**
 * Helpers for surfacing form validation failures clearly.
 *
 * The recurring complaint: a "Please fix the highlighted errors" toast appears
 * but the user can't tell which field is wrong — usually because the invalid
 * field is off-screen on a long form, or it's a custom control. These helpers
 * (1) build a toast that names the actual problems, and (2) scroll the first
 * invalid field into view.
 */

import type { FieldErrors } from 'react-hook-form';

/** Recursively flatten react-hook-form's nested error object into messages. */
export function collectFormErrorMessages(errors: FieldErrors): string[] {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const rec = node as Record<string, unknown>;
    if (typeof rec.message === 'string' && rec.message.length > 0) {
      out.push(rec.message);
      return; // leaf error — don't descend into its `ref`/`type`
    }
    for (const [key, value] of Object.entries(rec)) {
      if (key === 'ref' || key === 'types') continue;
      walk(value);
    }
  };
  walk(errors);
  return [...new Set(out)];
}

/** Build a concise toast message from a list of error strings. */
export function summarizeErrors(messages: string[], max = 4): string {
  if (messages.length === 0) return 'Please fix the highlighted errors before saving.';
  const shown = messages.slice(0, max).join(' · ');
  const extra = messages.length > max ? ` (+${messages.length - max} more)` : '';
  return `Please fix: ${shown}${extra}`;
}

/** Scroll the first invalid field into view and focus it (best-effort, client only). */
export function focusFirstInvalidField(): void {
  if (typeof document === 'undefined') return;
  // Defer so the DOM has rendered aria-invalid attributes for this submit.
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    try {
      el.focus({ preventScroll: true });
    } catch {
      /* not focusable — scrolling is enough */
    }
  });
}
