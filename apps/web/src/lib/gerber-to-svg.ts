import 'server-only';

import { logger } from '@/lib/logger';
import { unzipSync } from 'fflate';
import pcbStackup from 'pcb-stackup';

/**
 * Server-side Gerber → SVG board render via tracespace (pcb-stackup), done once
 * at upload so the client shows a lightweight SVG image instead of bundling the
 * stream-based tracespace toolchain into the browser. Input is a Gerber ZIP
 * (the usual fab output); each entry is fed to pcb-stackup, which identifies
 * layer types by filename and composites the top-view SVG.
 *
 * Best-effort: returns null on any failure (caller falls back to download).
 * pcb-stackup is external in next.config so the bundler leaves it alone.
 */
export async function convertGerberZipToSvg(zip: Buffer): Promise<string | null> {
  try {
    const files = unzipSync(new Uint8Array(zip));
    const decoder = new TextDecoder();
    const layers = Object.entries(files)
      .filter(([name, data]) => data.length > 0 && !name.endsWith('/'))
      .map(([name, data]) => ({
        filename: name.split('/').pop() ?? name,
        gerber: decoder.decode(data),
      }));
    if (layers.length === 0) return null;

    const stackup = await pcbStackup(layers);
    const top = stackup.top as { svg?: string } | undefined;
    const bottom = stackup.bottom as { svg?: string } | undefined;
    return top?.svg ?? bottom?.svg ?? null;
  } catch (err) {
    logger.error('convertGerberZipToSvg failed', { error: err });
    return null;
  }
}
