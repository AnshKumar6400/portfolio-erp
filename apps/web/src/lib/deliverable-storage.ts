import 'server-only';

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { env } from '@/lib/env';

const SUBDIR = 'deliverables';

export type DeliverableKind = 'gerber' | 'step' | 'glb' | 'kicad' | 'pdf' | 'image' | 'document';

const EXT_KIND: Array<[ReadonlyArray<string>, DeliverableKind]> = [
  [['.pdf'], 'pdf'],
  [['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'], 'image'],
  [['.step', '.stp', '.iges', '.igs'], 'step'],
  [['.glb', '.gltf'], 'glb'],
  [['.kicad_pcb', '.kicad_sch', '.kicad_pro'], 'kicad'],
  [['.gbr', '.ger', '.gerber', '.gtl', '.gbl', '.drl', '.xln', '.nc'], 'gerber'],
];

/** Best-effort kind inference from the file name; uploader can override. */
export function inferDeliverableKind(fileName: string): DeliverableKind {
  const ext = extname(fileName).toLowerCase();
  for (const [exts, kind] of EXT_KIND) {
    if (exts.includes(ext)) return kind;
  }
  return 'document';
}

function safeResolve(storagePath: string): string {
  const base = resolve(env.UPLOADS_DIR);
  const full = resolve(base, storagePath);
  // Guard against path traversal — the resolved path must stay under UPLOADS_DIR.
  if (full !== base && !full.startsWith(`${base}/`)) {
    throw new Error('Invalid storage path');
  }
  return full;
}

export async function storeDeliverableFile(
  projectId: string,
  file: File,
): Promise<{ storagePath: string; size: number }> {
  const dir = join(resolve(env.UPLOADS_DIR), SUBDIR, projectId);
  await mkdir(dir, { recursive: true });
  const ext = extname(file.name).toLowerCase();
  const stored = `${randomUUID()}${ext}`;
  const buf = Buffer.from(await file.arrayBuffer());
  await writeFile(join(dir, stored), buf);
  return { storagePath: `${SUBDIR}/${projectId}/${stored}`, size: buf.byteLength };
}

/**
 * Store a generated web preview (e.g. a GLB from STEP, or an SVG from Gerber)
 * next to its source deliverable. Returns the relative storage path.
 */
export async function storeDeliverablePreview(
  projectId: string,
  data: Buffer,
  ext: string,
): Promise<string> {
  const dir = join(resolve(env.UPLOADS_DIR), SUBDIR, projectId);
  await mkdir(dir, { recursive: true });
  const safeExt = ext.startsWith('.') ? ext : `.${ext}`;
  const stored = `${randomUUID()}${safeExt}`;
  await writeFile(join(dir, stored), data);
  return `${SUBDIR}/${projectId}/${stored}`;
}

export async function readDeliverableFile(storagePath: string): Promise<Buffer> {
  return readFile(safeResolve(storagePath));
}

export async function deleteDeliverableFile(storagePath: string): Promise<void> {
  try {
    await unlink(safeResolve(storagePath));
  } catch {
    /* already gone — ignore */
  }
}
