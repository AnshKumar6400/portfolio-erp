/**
 * POST /api/inventory/import
 *
 * Multipart upload with a `file` field (PDF). Stores the file, extracts text,
 * runs the deterministic per-vendor parser, and returns the parsed lines plus
 * the org's existing canonical names (for in-browser normalization context).
 * Unknown vendors return source:'manual' with empty lines. Role-gated.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { auth } from '@/lib/auth';
import { env } from '@/lib/env';
import { INTERNAL_ROLES } from '@/lib/roles';
import { extractPdfText, parseInvoice } from '@/server/invoice-parsers';
import { listCanonicalNames } from '@/server/queries/canonical-names';
import { NextResponse } from 'next/server';

const ALLOWED_ROLES = new Set<string>(INTERNAL_ROLES);

/**
 * GET /api/inventory/import — returns just the org's existing canonical names,
 * for the manual-entry path (start an import with no PDF). Role-gated.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!ALLOWED_ROLES.has(session.user.role)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) {
    return NextResponse.json({ ok: false, error: 'No company assigned' }, { status: 400 });
  }
  const existingNames = await listCanonicalNames(orgId);
  return NextResponse.json({ ok: true, existingNames });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!ALLOWED_ROLES.has(session.user.role)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) {
    return NextResponse.json({ ok: false, error: 'No company assigned' }, { status: 400 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid multipart form data' }, { status: 400 });
  }

  const fileEntry = formData.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return NextResponse.json(
      { ok: false, error: 'No file uploaded (field name: file)' },
      { status: 400 },
    );
  }
  const file = fileEntry as File;
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    return NextResponse.json({ ok: false, error: 'Only PDF files are accepted' }, { status: 400 });
  }

  const dir = join(resolve(env.UPLOADS_DIR), 'invoices');
  await mkdir(dir, { recursive: true });
  const fileName = `${randomUUID()}.pdf`;
  const relativePath = `invoices/${fileName}`;
  const bytes = await file.arrayBuffer();
  await writeFile(join(dir, fileName), Buffer.from(bytes));

  let text: string;
  try {
    text = await extractPdfText(new Uint8Array(bytes));
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: `PDF text extraction failed: ${err instanceof Error ? err.message : String(err)}`,
      },
      { status: 422 },
    );
  }

  const existingNames = await listCanonicalNames(orgId);
  const parsed = parseInvoice(text);

  if (parsed) {
    const lines = parsed.lines.map((l) => ({
      description: l.description,
      qty: l.qty,
      unitRate: l.unitRate,
      hsnSac: l.hsnSac,
      mpn: l.mpn,
      manufacturer: l.manufacturer,
    }));
    return NextResponse.json({
      ok: true,
      source: 'parser' as const,
      lines,
      existingNames,
      attachmentPath: relativePath,
    });
  }

  return NextResponse.json({
    ok: true,
    source: 'manual' as const,
    lines: [],
    existingNames,
    attachmentPath: relativePath,
  });
}
