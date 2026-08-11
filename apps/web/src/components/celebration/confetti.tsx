'use client';

import { type CelebrationOptions, onCelebrate } from '@/lib/celebrate';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rot: number;
  vr: number;
  /** 0 = ribbon (rect), 1 = dot (circle). */
  shape: 0 | 1;
  life: number;
  ttl: number;
}

const PALETTE = ['#10b981', '#34d399', '#fbbf24', '#0ea5e9', '#8b5cf6', '#f43f5e', '#ffffff'];
const GRAVITY = 0.12;
const DRAG = 0.99;
const MAX_PARTICLES = 600;

/**
 * Full-page confetti. Mounted once in the app shell; renders nothing until a
 * `celebrate()` call lands. Pure canvas, no dependencies. Honours
 * `prefers-reduced-motion` by skipping the burst entirely. Portalled to
 * <body> so it's never trapped by a transformed / container-query ancestor,
 * and pointer-events-none so it never blocks the UI.
 */
export function Confetti() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particles = useRef<Particle[]>([]);
  const raf = useRef<number | null>(null);
  const lastBurst = useRef(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
    };
    resize();
    window.addEventListener('resize', resize);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

    const tick = () => {
      const h = window.innerHeight;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const ps = particles.current;
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        if (!p) continue;
        p.vy += GRAVITY;
        p.vx *= DRAG;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        p.life += 1;
        if (p.life >= p.ttl || p.y - p.size > h) {
          ps.splice(i, 1);
          continue;
        }
        const fade = Math.max(0, 1 - p.life / p.ttl);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x * dpr, p.y * dpr);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 1) {
          ctx.beginPath();
          ctx.arc(0, 0, (p.size / 2) * dpr, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect((-p.size / 2) * dpr, (-p.size / 4) * dpr, p.size * dpr, (p.size / 2) * dpr);
        }
        ctx.restore();
      }
      if (ps.length > 0) {
        raf.current = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        raf.current = null;
      }
    };

    const burst = (opts: CelebrationOptions) => {
      // No motion for users who asked for none — the milestone toast still shows.
      if (reduced.matches) return;
      // Coalesce simultaneous milestones (e.g. a level-up that's also an
      // evolution) into one burst instead of an overwhelming stack.
      const now = Date.now();
      if (now - lastBurst.current < 600) return;
      lastBurst.current = now;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const ox = (opts.origin?.x ?? 0.5) * w;
      const oy = (opts.origin?.y ?? 0.36) * h;
      const colors = opts.colors && opts.colors.length > 0 ? opts.colors : PALETTE;
      // Scale the count to the viewport so it reads as "full page" on any screen.
      const count = Math.max(90, Math.min(180, Math.round((w * h) / 12000)));
      for (let k = 0; k < count; k++) {
        if (particles.current.length >= MAX_PARTICLES) break;
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15;
        const speed = 6 + Math.random() * 9;
        particles.current.push({
          x: ox + (Math.random() - 0.5) * 40,
          y: oy + (Math.random() - 0.5) * 20,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 6 + Math.random() * 7,
          color: colors[Math.floor(Math.random() * colors.length)] ?? PALETTE[0] ?? '#10b981',
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.3,
          shape: Math.random() > 0.5 ? 1 : 0,
          life: 0,
          ttl: 90 + Math.random() * 60,
        });
      }
      if (raf.current == null) raf.current = requestAnimationFrame(tick);
    };

    const off = onCelebrate(burst);
    return () => {
      off();
      window.removeEventListener('resize', resize);
      if (raf.current != null) cancelAnimationFrame(raf.current);
      raf.current = null;
      particles.current = [];
    };
  }, [mounted]);

  if (!mounted) return null;
  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      tabIndex={-1}
      className="pointer-events-none fixed inset-0 z-[100]"
    />,
    document.body,
  );
}
