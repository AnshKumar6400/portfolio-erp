'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * In-browser 3D preview for GLB/GLTF deliverables, powered by Google's
 * <model-viewer> (Apache-2.0). The library is browser-only, so it is imported
 * lazily inside an effect and the element is created imperatively — it never
 * runs during SSR and needs no custom-element JSX typing. The model is fetched
 * by <model-viewer> from the gated, same-origin download route (session cookie
 * carries authorization).
 *
 * STEP/IGES are not rendered directly here — they are converted to GLB
 * server-side (see the deliverables pipeline) or offered as a download.
 */
export function Model3DViewer({ url }: { url: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    (async () => {
      try {
        await import('@google/model-viewer');
        if (cancelled || !container) return;

        const el = document.createElement('model-viewer');
        el.setAttribute('src', url);
        el.setAttribute('camera-controls', '');
        el.setAttribute('auto-rotate', '');
        el.setAttribute('shadow-intensity', '1');
        el.setAttribute('style', 'width:100%;height:70vh;background:transparent');
        el.addEventListener('load', () => {
          if (!cancelled) setStatus('ready');
        });
        el.addEventListener('error', () => {
          if (!cancelled) setStatus('error');
        });
        container.appendChild(el);
      } catch {
        if (!cancelled) setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      if (container) container.innerHTML = '';
    };
  }, [url]);

  return (
    <div className="relative bg-[#0b1020]">
      <div ref={containerRef} className="h-[70vh] w-full" />
      {status !== 'ready' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-white/70">
          {status === 'error' ? (
            <p className="text-center text-white/60">
              3D preview unavailable — use the Download button.
            </p>
          ) : (
            <>
              <span className="size-7 animate-spin rounded-full border-2 border-white/20 border-t-white/70" />
              <p>Loading 3D model…</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
