/**
 * POST /api/attachments
 *
 * Stores a single uploaded file (PDF or image) under UPLOADS_DIR/references/
 * and returns its relative path. Used for vendor-bill reference scans — no
 * parsing or inventory side-effects. Role-gated: ceo | accountant.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { auth } from '@/lib/auth';
import { env } from '@/lib/env';
import { INTERNAL_ROLES } from '@/lib/roles';
import { NextResponse } from 'next/server';

const ALLOWED_ROLES = new Set<string>(INTERNAL_ROLES);
const ALLOWED_EXT = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const CONTENT_TYPE: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

/**
 * GET /api/attachments?path=references/<uuid>.<ext>
 *
 * Streams back a previously uploaded reference scan / receipt. Role-gated and
 * hardened against path traversal — only files directly under UPLOADS_DIR are
 * served, and the filename must be a UUID with an allowed extension.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.isActive === false) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!ALLOWED_ROLES.has(session.user.role)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  const rel = new URL(req.url).searchParams.get('path') ?? '';
  // references/<uuid>.<ext> only — no slashes beyond the one folder, no traversal.
  if (!/^references\/[a-f0-9-]{36}\.(pdf|png|jpe?g|webp)$/i.test(rel)) {
    return NextResponse.json({ ok: false, error: 'Invalid path' }, { status: 400 });
  }

  const base = resolve(env.UPLOADS_DIR);
  const full = resolve(base, rel);
  if (!full.startsWith(`${base}/`) && full !== base) {
    return NextResponse.json({ ok: false, error: 'Invalid path' }, { status: 400 });
  }

  try {
    const data = await readFile(full);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        'Content-Type': CONTENT_TYPE[extname(rel).toLowerCase()] ?? 'application/octet-stream',
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });
  }
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.isActive === false) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!ALLOWED_ROLES.has(session.user.role)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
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
  const ext = extname(file.name).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    return NextResponse.json(
      { ok: false, error: 'Only PDF or image files are accepted' },
      { status: 400 },
    );
  }
  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { ok: false, error: 'Files must be between 1 byte and 10 MB' },
      { status: 400 },
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const signatures: Record<string, Buffer> = {
    '.pdf': Buffer.from('%PDF-'),
    '.png': Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    '.jpg': Buffer.from([0xff, 0xd8, 0xff]),
    '.jpeg': Buffer.from([0xff, 0xd8, 0xff]),
    '.webp': Buffer.from('RIFF'),
  };
  const signature = signatures[ext];
  if (!signature || !bytes.subarray(0, signature.length).equals(signature)) {
    return NextResponse.json(
      { ok: false, error: 'File content does not match its extension' },
      { status: 400 },
    );
  }

  const dir = join(resolve(env.UPLOADS_DIR), 'references');
  await mkdir(dir, { recursive: true });

  const fileName = `${randomUUID()}${ext}`;
  const relativePath = `references/${fileName}`;
  await writeFile(join(dir, fileName), bytes);

  return NextResponse.json({ ok: true, attachmentPath: relativePath });
}
