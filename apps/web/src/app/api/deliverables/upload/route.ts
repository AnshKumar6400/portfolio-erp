/**
 * POST /api/deliverables/upload
 *
 * Stores a project deliverable under UPLOADS_DIR/deliverables/<projectId>/ and
 * inserts an app_deliverable row (status: draft). Role-gated: ceo | pm |
 * accountant. The deliverable is hidden from the client until published.
 */

import { appDeliverable, appProject, appProjectMilestone } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  type DeliverableKind,
  deleteDeliverableFile,
  inferDeliverableKind,
  storeDeliverableFile,
  storeDeliverablePreview,
} from '@/lib/deliverable-storage';
import { convertGerberZipToSvg } from '@/lib/gerber-to-svg';
import { logger } from '@/lib/logger';
import { MANAGER_ROLES } from '@/lib/roles';
import { convertStepToGlb } from '@/lib/step-to-glb';
import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';

// STEP files larger than this are stored without a GLB preview (conversion is
// CPU/memory heavy) — they remain downloadable.
const STEP_CONVERT_MAX_BYTES = 25 * 1024 * 1024;
// Gerber ZIPs larger than this skip the SVG render (still downloadable).
const GERBER_CONVERT_MAX_BYTES = 30 * 1024 * 1024;

const WRITE_ROLES = new Set<string>(MANAGER_ROLES);
const KINDS: ReadonlySet<DeliverableKind> = new Set([
  'gerber',
  'step',
  'glb',
  'kicad',
  'pdf',
  'image',
  'document',
]);
const MAX_BYTES = 50 * 1024 * 1024; // 50 MB

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  if (!WRITE_ROLES.has(session.user.role)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }
  const orgId = session.user.orgId;
  if (!orgId) {
    return NextResponse.json({ ok: false, error: 'No org' }, { status: 400 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid form data' }, { status: 400 });
  }

  const fileEntry = formData.get('file');
  const projectId = formData.get('projectId');
  if (!fileEntry || typeof fileEntry === 'string' || typeof projectId !== 'string') {
    return NextResponse.json(
      { ok: false, error: 'file and projectId are required' },
      { status: 400 },
    );
  }
  const file = fileEntry as File;
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ ok: false, error: 'File exceeds 50 MB' }, { status: 413 });
  }

  // Project must belong to the caller's org.
  const [project] = await db
    .select({ id: appProject.id, organizationId: appProject.organizationId })
    .from(appProject)
    .where(and(eq(appProject.id, projectId), eq(appProject.orgId, orgId)))
    .limit(1);
  if (!project) {
    return NextResponse.json({ ok: false, error: 'Project not found' }, { status: 404 });
  }

  const titleRaw = formData.get('title');
  const title = typeof titleRaw === 'string' && titleRaw.trim() ? titleRaw.trim() : file.name;

  const kindRaw = formData.get('kind');
  const kind: DeliverableKind =
    typeof kindRaw === 'string' && KINDS.has(kindRaw as DeliverableKind)
      ? (kindRaw as DeliverableKind)
      : inferDeliverableKind(file.name);

  const milestoneRaw = formData.get('milestoneId');
  const milestoneId =
    typeof milestoneRaw === 'string' && milestoneRaw.length > 0 ? milestoneRaw : null;

  if (milestoneId) {
    const [milestone] = await db
      .select({ id: appProjectMilestone.id })
      .from(appProjectMilestone)
      .where(
        and(eq(appProjectMilestone.id, milestoneId), eq(appProjectMilestone.projectId, project.id)),
      )
      .limit(1);
    if (!milestone) {
      return NextResponse.json(
        { ok: false, error: 'Milestone does not belong to this project' },
        { status: 400 },
      );
    }
  }

  let storagePath: string | null = null;
  let previewPath: string | null = null;

  try {
    const stored = await storeDeliverableFile(project.id, file);
    storagePath = stored.storagePath;

    // STEP/IGES → GLB at upload so the client previews a light GLB via <model-viewer>.
    // Best-effort + size-gated; on failure the deliverable still works (download only).
    if (kind === 'step' && stored.size <= STEP_CONVERT_MAX_BYTES) {
      try {
        const buf = Buffer.from(await file.arrayBuffer());
        const glb = await convertStepToGlb(buf);
        if (glb) previewPath = await storeDeliverablePreview(project.id, glb, '.glb');
      } catch {
        /* leave previewPath null — download fallback */
      }
    }

    // Gerber ZIP → SVG board render so the client previews an image.
    if (!previewPath && kind === 'gerber' && stored.size <= GERBER_CONVERT_MAX_BYTES) {
      try {
        const buf = Buffer.from(await file.arrayBuffer());
        const svg = await convertGerberZipToSvg(buf);
        if (svg)
          previewPath = await storeDeliverablePreview(project.id, Buffer.from(svg, 'utf8'), '.svg');
      } catch {
        /* leave previewPath null — download fallback */
      }
    }

    const [row] = await db
      .insert(appDeliverable)
      .values({
        orgId,
        projectId: project.id,
        milestoneId,
        organizationId: project.organizationId,
        title,
        kind,
        storagePath,
        previewPath,
        fileName: file.name,
        fileSize: stored.size,
        contentType: file.type || null,
        status: 'draft',
        clientVisible: true,
        uploadedBy: session.user.id,
      })
      .returning({ id: appDeliverable.id });

    if (!row) throw new Error('Deliverable insert returned no row');
    return NextResponse.json({ ok: true, id: row.id });
  } catch (error) {
    await Promise.all([
      storagePath ? deleteDeliverableFile(storagePath) : Promise.resolve(),
      previewPath ? deleteDeliverableFile(previewPath) : Promise.resolve(),
    ]);
    logger.error('deliverable upload failed', { projectId: project.id, error });
    return NextResponse.json({ ok: false, error: 'Unable to save deliverable' }, { status: 500 });
  }
}
