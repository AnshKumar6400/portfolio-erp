/**
 * Escape a value for safe interpolation into an HTML string (email bodies,
 * server-rendered fragments). Use this for every untrusted `${…}` placed
 * inside markup that isn't escaped by a templating engine.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
