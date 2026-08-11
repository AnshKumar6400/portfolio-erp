/**
 * AI description enhancer — HuggingFace free Inference API (standard format).
 * Works on free-tier accounts. No paid plan needed.
 *
 * Setup: huggingface.co → Settings → Access Tokens → New token (read)
 *        Add HF_TOKEN to environment variables.
 */

import { auth } from '@/lib/auth';
import { env } from '@/lib/env';
import { isInternal } from '@/lib/roles';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

// Router auto-selects the provider (Groq, Together, etc.) — free tier, fast
const MODEL = 'meta-llama/Llama-3.1-8B-Instruct';
const HF_URL = 'https://router.huggingface.co/v1/chat/completions';

const PROMPT_TEMPLATE = (description: string) =>
  `<s>[INST] You are a professional line-item writer for Rapid Circuitry, an electronics and engineering company in Hyderabad, India. Expand the brief description into a professional 1-2 sentence B2B sales invoice line item using electronics/PCB/engineering terminology. Return ONLY the expanded description. Maximum 160 characters. No quotes, no labels.\n\nExamples:\npcb design → Custom PCB design and layout services including schematic capture, component placement, DRC review, and Gerber file generation.\nassembly → SMT and through-hole PCB assembly with solder paste printing, pick-and-place, reflow, and post-assembly AOI inspection.\n\nBrief description: "${description}" [/INST]`;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || !isInternal(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (!env.HF_TOKEN) {
    return NextResponse.json(
      {
        error: 'HF_TOKEN not configured.',
        setup: [
          '1. huggingface.co → Sign up free',
          '2. Settings → Access Tokens → New token (read)',
          '3. Add HF_TOKEN=hf_xxx to your environment',
        ],
      },
      { status: 503 },
    );
  }

  let description = '';
  try {
    const body = (await req.json()) as { description?: string };
    description = body.description?.trim() ?? '';
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  if (!description) {
    return NextResponse.json({ error: 'description is required' }, { status: 400 });
  }
  if (description.length > 500) {
    return NextResponse.json(
      { error: 'description must be 500 characters or fewer' },
      { status: 400 },
    );
  }

  console.log('[AI] Enhancing description:', description.slice(0, 60));
  console.log('[AI] Using model:', MODEL);
  console.log('[AI] HF_TOKEN present:', !!env.HF_TOKEN);

  try {
    const hfRes = await fetch(HF_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.HF_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'user', content: PROMPT_TEMPLATE(description) }],
        max_tokens: 100,
        temperature: 0.3,
      }),
      signal: AbortSignal.timeout(30_000),
    });

    const raw = await hfRes.text();
    console.log('[AI] HF response status:', hfRes.status);
    console.log('[AI] HF response body:', raw.slice(0, 300));

    if (hfRes.status === 503) {
      return NextResponse.json(
        { error: 'Model is loading, please try again in 10 seconds.' },
        { status: 503 },
      );
    }

    if (hfRes.status === 429) {
      return NextResponse.json(
        { error: 'Rate limit reached. Try again in a minute.' },
        { status: 429 },
      );
    }

    if (!hfRes.ok) {
      console.error('[AI] HF error:', hfRes.status, raw.slice(0, 400));
      return NextResponse.json(
        { error: 'Description service is temporarily unavailable.' },
        { status: 502 },
      );
    }

    const data = JSON.parse(raw) as { choices?: Array<{ message?: { content?: string } }> };
    const enhanced = data?.choices?.[0]?.message?.content?.trim() ?? '';
    console.log('[AI] Generated:', enhanced.slice(0, 100));

    if (!enhanced) {
      return NextResponse.json({ error: 'Model returned empty output' }, { status: 500 });
    }

    return NextResponse.json({ enhanced });
  } catch (err) {
    console.error('[AI] Fetch exception:', err);
    return NextResponse.json(
      { error: 'Description service is temporarily unavailable.' },
      { status: 502 },
    );
  }
}
