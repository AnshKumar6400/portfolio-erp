'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * In-browser preview for native KiCad files (.kicad_pcb / .kicad_sch) via
 * KiCanvas (MIT, alpha). KiCanvas has no npm package, so its web-component
 * bundle is loaded from its CDN at runtime — no build/bundle impact. KiCanvas
 * detects PCB vs schematic from the file content, so the extensionless gated
 * URL works. Any failure (CDN/CSP/parse) falls back to the download button.
 *
 * For production hardening / strict CSP, self-host the bundle in /public and
 * point KICANVAS_SRC at it (and allow it in script-src). KiCanvas only renders
 * KiCad-native files — Altium/EAGLE are previewed via their Gerber/STEP/PDF
 * exports instead.
 */
const KICANVAS_SRC = 'https://kicanvas.org/kicanvas/kicanvas.js';

let loadPromise: Promise<void> | null = null;

function loadKiCanvas(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.customElements?.get('kicanvas-embed')) return Promise.resolve();
  if (!loadPromise) {
    loadPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.type = 'module';
      script.src = KICANVAS_SRC;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('KiCanvas failed to load'));
      document.head.appendChild(script);
    });
  }
  return loadPromise;
}

export function KiCadViewer({ url }: { url: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    loadKiCanvas()
      .then(() => {
        if (cancelled || !container) return;
        const el = document.createElement('kicanvas-embed');
        el.setAttribute('src', url);
        el.setAttribute('controls', 'basic');
        el.setAttribute('style', 'width:100%;height:70vh;display:block');
        container.appendChild(el);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });

    return () => {
      cancelled = true;
      if (container) container.innerHTML = '';
    };
  }, [url]);

  return (
    <div className="relative bg-[#0b1020]">
      <div ref={containerRef} className="min-h-[70vh] w-full" />
      {status !== 'ready' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-white/70">
          {status === 'error' ? (
            <p className="text-center text-white/60">
              KiCad preview unavailable — use the Download button.
            </p>
          ) : (
            <>
              <span className="size-7 animate-spin rounded-full border-2 border-white/20 border-t-white/70" />
              <p>Loading KiCad viewer…</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
