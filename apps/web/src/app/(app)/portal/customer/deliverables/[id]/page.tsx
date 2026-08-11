import { KiCadViewer } from '@/components/projects/KiCadViewer';
import { Model3DViewer } from '@/components/projects/Model3DViewer';
import { Badge } from '@/components/ui/badge';
import { appDeliverable } from '@/db/schema';
import { auth } from '@/lib/auth';
import { getVerifiedCustomerPortalContact } from '@/lib/customer-portal';
import { db } from '@/lib/db';
import { eq } from 'drizzle-orm';
import { ChevronLeft, Download, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'Deliverable — Rapid Circuitry' };

const KIND_LABEL: Record<string, string> = {
  gerber: 'PCB / Gerber',
  step: '3D model (STEP)',
  glb: '3D model',
  kicad: 'KiCad file',
  pdf: 'Document',
  image: 'Image',
  document: 'File',
};

export default async function ClientDeliverablePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect('/login');
  if (session.user.role !== 'client') redirect('/dashboard');

  const contact = await getVerifiedCustomerPortalContact(session.user);
  if (!contact) notFound();

  const { id } = await params;
  const [d] = await db.select().from(appDeliverable).where(eq(appDeliverable.id, id)).limit(1);
  if (!d || !d.organizationId || !d.clientVisible || d.status !== 'published') notFound();

  if (contact.organizationId !== d.organizationId || contact.orgId !== d.orgId) notFound();

  const downloadUrl = `/api/deliverables/${d.id}/download`;
  const inlineUrl = `${downloadUrl}?inline=1`;
  const previewUrl = `${downloadUrl}?preview=1&inline=1`;
  // STEP previews via the GLB generated at upload; raw GLB previews directly.
  const has3dPreview = d.kind === 'glb' || (d.kind === 'step' && Boolean(d.previewPath));
  // Gerber previews via the SVG board render generated at upload.
  const hasGerberPreview = d.kind === 'gerber' && Boolean(d.previewPath);
  // 3D / PCB / KiCad render on a dark stage; PDFs and images on a light surface.
  const darkStage = has3dPreview || hasGerberPreview || d.kind === 'kicad';

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/portal/customer/projects"
          className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="size-4" />
          My Projects
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <Badge variant="secondary">{KIND_LABEL[d.kind] ?? d.kind}</Badge>
            <h1 className="text-2xl font-bold tracking-tight">{d.title}</h1>
            <p className="text-sm text-muted-foreground">{d.fileName}</p>
          </div>
          <a
            href={downloadUrl}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-card transition-all hover:-translate-y-0.5 hover:shadow-pop"
          >
            <Download className="size-4" />
            Download
          </a>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
        {d.kind === 'pdf' ? (
          <iframe title={d.title} src={inlineUrl} className="h-[75vh] w-full" />
        ) : d.kind === 'image' ? (
          <div className="flex justify-center bg-muted/30 p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={inlineUrl} alt={d.title} className="max-h-[75vh] w-auto rounded-md" />
          </div>
        ) : has3dPreview ? (
          <Model3DViewer url={d.kind === 'glb' ? inlineUrl : previewUrl} />
        ) : hasGerberPreview ? (
          <div className="bg-[#0b1020] p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={`${d.title} — PCB render`}
              className="mx-auto max-h-[75vh] w-auto"
            />
          </div>
        ) : d.kind === 'kicad' ? (
          <KiCadViewer url={inlineUrl} />
        ) : (
          <div className="p-12 text-center">
            <p className="mx-auto max-w-md text-sm text-muted-foreground">
              In-browser preview for {KIND_LABEL[d.kind] ?? d.kind} files is coming soon. Use the
              Download button to view this deliverable.
            </p>
          </div>
        )}
      </div>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5 text-primary" />
        Shared securely by Rapid Circuitry — {darkStage ? 'interactive preview' : 'preview'} above,
        original file available via Download.
      </p>
    </div>
  );
}
