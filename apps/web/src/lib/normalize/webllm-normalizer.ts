'use client';

/**
 * In-browser canonicalizer backed by WebLLM (WebGPU). Loads a small instruct
 * model into the browser (cached after first download) and turns each raw
 * description into a canonical item name. Degrades gracefully: callers fall
 * back to the pre-cleaned description if WebGPU/model is unavailable.
 */

import { preCleanDescription } from './canonical';
import { buildNormalizationPrompt } from './prompt';

export const NORMALIZER_MODEL = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC';

export interface Normalizer {
  /** Canonicalize one description against the known names. Returns a short name. */
  normalize(description: string, existingNames: string[]): Promise<string>;
}

export function isWebGpuAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

/**
 * Create a normalizer. `onProgress` reports model-download progress (0..1 text).
 * Throws if WebGPU is unavailable — callers should catch and use the manual fallback.
 */
export async function createNormalizer(onProgress?: (text: string) => void): Promise<Normalizer> {
  if (!isWebGpuAvailable()) throw new Error('WebGPU not available in this browser');

  const webllm = await import('@mlc-ai/web-llm');
  const engine = await webllm.CreateMLCEngine(NORMALIZER_MODEL, {
    initProgressCallback: (r) => onProgress?.(r.text),
  });

  return {
    async normalize(description, existingNames) {
      const cleaned = preCleanDescription(description);
      const { system, user } = buildNormalizationPrompt(cleaned, existingNames);
      const reply = await engine.chat.completions.create({
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0,
        max_tokens: 24,
      });
      const out = reply.choices[0]?.message?.content?.trim() ?? '';
      // Model must return only the name; fall back to cleaned text if it returns empty.
      return out.split('\n')[0]?.trim() || cleaned;
    },
  };
}
