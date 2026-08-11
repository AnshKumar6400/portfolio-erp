import 'server-only';

import { logger } from '@/lib/logger';

/**
 * Server-side STEP/IGES → GLB conversion via OpenCASCADE (occt-import-js, WASM)
 * and @gltf-transform (GLB writer). Done once at upload so the browser previews a
 * light GLB through <model-viewer> instead of shipping the OCCT kernel to every
 * client. Best-effort: returns null on any failure (caller falls back to download).
 *
 * Requires the Node runtime. occt-import-js is marked external in next.config so it
 * loads from node_modules at runtime and emscripten locates its own `.wasm` sibling
 * — we must NOT reference the .wasm path here or the bundler tries to inline it.
 */
export async function convertStepToGlb(step: Buffer): Promise<Buffer | null> {
  try {
    const factory = (await import('occt-import-js')).default;
    const occt = await factory();

    const result = occt.ReadStepFile(new Uint8Array(step), null);
    if (!result?.success || !result.meshes?.length) return null;

    const { Document, NodeIO } = await import('@gltf-transform/core');
    const doc = new Document();
    const buffer = doc.createBuffer();
    const scene = doc.createScene();

    let added = 0;
    for (const m of result.meshes) {
      const pos = m.attributes?.position?.array;
      const idx = m.index?.array;
      if (!pos?.length || !idx?.length) continue;

      const prim = doc.createPrimitive();
      prim.setAttribute(
        'POSITION',
        doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer),
      );
      const nrm = m.attributes?.normal?.array;
      if (nrm?.length === pos.length) {
        prim.setAttribute(
          'NORMAL',
          doc.createAccessor().setType('VEC3').setArray(new Float32Array(nrm)).setBuffer(buffer),
        );
      }
      prim.setIndices(
        doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)).setBuffer(buffer),
      );
      scene.addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
      added++;
    }
    if (added === 0) return null;

    const glb = await new NodeIO().writeBinary(doc);
    return Buffer.from(glb);
  } catch (err) {
    logger.error('convertStepToGlb failed', { error: err });
    return null;
  }
}
