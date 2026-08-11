import { auth } from '@/lib/auth';
import { generatePoPdf } from '@/lib/pdf/generate';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return new Response('Unauthorized', { status: 401 });
  if (session.user.role === 'client' || session.user.role === 'vendor') {
    return new Response('Forbidden', { status: 403 });
  }

  const { id } = await params;
  const orgId = (session.user as { orgId?: string }).orgId;
  if (!orgId) return new Response('No org', { status: 403 });

  const result = await generatePoPdf(id, orgId);
  if (!result) return new Response('Not found', { status: 404 });

  // docNumber may contain slashes (RC/2026-27/0003) — make a safe filename
  const safe = result.filename.replace(/[/\\]/g, '-');

  return new Response(result.buffer, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${safe}"`,
    },
  });
}
