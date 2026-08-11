import { auth } from '@/lib/auth';
import { generateCertificatePdf } from '@/lib/pdf/generate';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return new Response('Unauthorized', { status: 401 });
  if (session.user.role === 'client' || session.user.role === 'vendor')
    return new Response('Forbidden', { status: 403 });
  const orgId = session.user.orgId;
  if (!orgId) return new Response('No organization selected', { status: 403 });
  const { id } = await params;
  const result = await generateCertificatePdf(id, orgId);
  if (!result) return new Response('Not found', { status: 404 });
  return new Response(result.buffer, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${result.filename.replace(/[/\\]/g, '-')}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
