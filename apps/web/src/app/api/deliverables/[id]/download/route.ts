/**
 * GET /api/deliverables/[id]/download
 *
 * Authorizes the caller (internal staff for the owning org, OR the client whose
 * organization the deliverable belongs to — only when published & visible),
 * writes an append-only download-audit row, then streams the file. Append
 * `?inline=1` to preview (PDF/image) instead of forcing a download.
 *
 * The file is never handed out as a raw URL — every access goes through this
 * gate so re-downloads are authorised and audited.
 */

import { appDeliverable, appDeliverableDownload } from '@/db/schema';
import { auth } from '@/lib/auth';
import { getVerifiedCustomerPortalContact } from '@/lib/customer-portal';
import { db } from '@/lib/db';
import { readDeliverableFile } from '@/lib/deliverable-storage';
import { logger } from '@/lib/logger';
import { INTERNAL_ROLES } from '@/lib/roles';
import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';

const INTERNAL_STAFF = new Set<string>(INTERNAL_ROLES);

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await ctx.params;
  const [d] = await db.select().from(appDeliverable).where(eq(appDeliverable.id, id)).limit(1);
  if (!d) {
    return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });
  }

  const role = session.user.role;
  let authorized = false;

  if (INTERNAL_STAFF.has(role) && session.user.orgId === d.orgId) {
    authorized = true;
  } else if (
    session.user.role === 'client' &&
    d.organizationId &&
    d.clientVisible &&
    d.status === 'published'
  ) {
    const contact = await getVerifiedCustomerPortalContact(session.user);
    authorized = Boolean(
      contact && contact.organizationId === d.organizationId && contact.orgId === d.orgId,
    );
  }

  if (!authorized) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  // Append-only audit before serving bytes.
  try {
    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
      req.headers.get('x-real-ip') ??
      null;
    await db.insert(appDeliverableDownload).values({
      deliverableId: d.id,
      userId: session.user.id,
      organizationId: d.organizationId,
      ip: ip ? ip.slice(0, 64) : null,
      userAgent: req.headers.get('user-agent'),
    });
  } catch (err) {
    logger.error('deliverable download audit failed', { deliverableId: d.id, error: err });
  }

  let buffer: Buffer;
  const url = new URL(req.url);
  const inline = url.searchParams.get('inline') === '1';
  // ?preview=1 serves the generated web preview (GLB from STEP, SVG from Gerber)
  // instead of the original binary. Always inline.
  const wantPreview = url.searchParams.get('preview') === '1' && Boolean(d.previewPath);
  const path = wantPreview ? (d.previewPath as string) : d.storagePath;

  try {
    buffer = await readDeliverableFile(path);
  } catch {
    return NextResponse.json({ ok: false, error: 'File unavailable' }, { status: 410 });
  }

  const previewContentType = path.endsWith('.glb')
    ? 'model/gltf-binary'
    : path.endsWith('.svg')
      ? 'image/svg+xml'
      : 'application/octet-stream';

  // Content types we're willing to serve inline on the app origin. A malicious
  // upload can set d.contentType to text/html (or a scripted SVG); serving that
  // inline on our origin would be stored XSS. Anything not on this allowlist is
  // forced to download as an opaque octet-stream. SVG is permitted inline only
  // for app-generated gerber previews and is neutralised by the sandbox CSP
  // below, which blocks script execution if the file is opened as a document.
  const INLINE_SAFE = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/gif',
    'image/webp',
    'model/gltf-binary',
    'image/svg+xml',
  ]);

  const rawType = wantPreview ? previewContentType : d.contentType || 'application/octet-stream';
  const wantsInline = inline || wantPreview;
  const forceAttachment = wantsInline && !INLINE_SAFE.has(rawType);
  const disposition = wantsInline && !forceAttachment ? 'inline' : 'attachment';
  const contentType = forceAttachment ? 'application/octet-stream' : rawType;
  const safeName = d.fileName.replace(/[^\w.\-]+/g, '_');

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(buffer.byteLength),
      'Content-Disposition': `${disposition}; filename="${safeName}"`,
      'Cache-Control': 'private, no-store',
      // Defence in depth: never sniff a different type, and sandbox the response
      // so even an inline html/svg cannot run script in our origin.
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
    },
  });
}
