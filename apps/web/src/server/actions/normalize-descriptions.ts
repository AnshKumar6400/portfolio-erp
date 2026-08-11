'use server';

import { requireRole } from '@/lib/auth';
import { preCleanDescription } from '@/lib/normalize/canonical';
import { buildNormalizationPrompt } from '@/lib/normalize/prompt';
import { INTERNAL_ROLES } from '@/lib/roles';

const GROQ_API = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.1-8b-instant';

/**
 * Upper bound on descriptions normalized per call. This action fans out one
 * external LLM request per item, so an unbounded array is a cost / quota-
 * exhaustion vector. A single inventory import well under this; callers that
 * exceed it should batch. The client falls back to pre-cleaned names on throw.
 */
const MAX_NORMALIZE_ITEMS = 1000;

async function normalizeOne(description: string, existingNames: string[]): Promise<string> {
  const cleaned = preCleanDescription(description);
  const { system, user } = buildNormalizationPrompt(cleaned, existingNames);

  const res = await fetch(GROQ_API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      max_tokens: 24,
      temperature: 0,
    }),
  });

  if (!res.ok) throw new Error(`Groq API ${res.status}`);

  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const out = data.choices?.[0]?.message?.content?.trim() ?? '';
  return out.split('\n')[0]?.trim() || cleaned;
}

/**
 * Normalize raw vendor descriptions to canonical item names via Groq API.
 * Falls back to pre-cleaned description if any individual call fails.
 * Groq free tier: ~14,400 req/day — plenty for inventory imports.
 */
export async function normalizeDescriptions(
  descriptions: string[],
  existingNames: string[],
): Promise<string[]> {
  // This is an exposed Server Action that fans out to a rate-limited external
  // LLM. Gate it to the same roles as the inventory import that consumes it so
  // it can't be used as an unauthenticated cost / quota sink or LLM proxy.
  await requireRole(INTERNAL_ROLES);

  if (descriptions.length > MAX_NORMALIZE_ITEMS) {
    throw new Error(
      `Too many descriptions to normalize (${descriptions.length} > ${MAX_NORMALIZE_ITEMS})`,
    );
  }

  if (!process.env.GROQ_API_KEY) {
    return descriptions.map(preCleanDescription);
  }

  const results: string[] = [];
  const CONCURRENCY = 5;

  for (let i = 0; i < descriptions.length; i += CONCURRENCY) {
    const batch = descriptions.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(
      batch.map((d) => normalizeOne(d, existingNames).catch(() => preCleanDescription(d))),
    );
    results.push(...batchResults);
  }

  return results;
}
