/**
 * Builds the system+user messages for canonicalizing one item description.
 * Pure string assembly — no model calls here.
 */

const SYSTEM = `You normalize electronic-component descriptions into a short CANONICAL item name used to group stock.

Rules:
- Return ONLY the canonical name, nothing else. No quotes, no explanation.
- Keep the distinguishing value: "Resistor 10k" and "Resistor 30k" are DIFFERENT items.
- Collapse model/package/manufacturer variants of the same part into ONE family name:
  e.g. every ESP32 variant (ESP32-WROOM-32, ESP32-S, ESP32 dev board) -> "ESP32".
- Ignore vendor SKUs, catalog numbers, packaging, and reel/cut-tape notes.
- If an existing item name already fits, REUSE it exactly (same spelling/case).
- Prefer concise Title Case, e.g. "Resistor 10k", "Capacitor 100nF", "ESP32".`;

export function buildNormalizationPrompt(
  cleaned: string,
  existingNames: string[],
): { system: string; user: string } {
  const existingBlock =
    existingNames.length > 0
      ? `Existing item names (reuse one if it fits):\n${existingNames.map((n) => `- ${n}`).join('\n')}\n\n`
      : '';
  const user = `${existingBlock}Description:\n${cleaned}\n\nCanonical name:`;
  return { system: SYSTEM, user };
}
