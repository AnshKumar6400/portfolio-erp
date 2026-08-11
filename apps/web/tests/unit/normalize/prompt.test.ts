import { buildNormalizationPrompt } from '@/lib/normalize/prompt';
import { describe, expect, it } from 'vitest';

describe('buildNormalizationPrompt', () => {
  it('includes the cleaned description in the user message', () => {
    const { user } = buildNormalizationPrompt('CRGCQ0805 Yageo 10k resistor', []);
    expect(user).toContain('CRGCQ0805 Yageo 10k resistor');
  });

  it('lists existing names so the model can reuse them', () => {
    const { user } = buildNormalizationPrompt('10k res', ['Resistor 10k', 'ESP32']);
    expect(user).toContain('Resistor 10k');
    expect(user).toContain('ESP32');
  });

  it('omits the existing-names block when there are none', () => {
    const { user } = buildNormalizationPrompt('10k res', []);
    expect(user.toLowerCase()).not.toContain('existing item names');
  });

  it('system prompt states the company grouping convention', () => {
    const { system } = buildNormalizationPrompt('x', []);
    expect(system).toMatch(/canonical/i);
  });
});
