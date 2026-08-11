/**
 * Celebration bus — pure, dependency-free. A tiny in-memory pub/sub so any
 * client component can trigger the full-page confetti overlay without prop
 * drilling or context. The overlay (`<Confetti />`, mounted once in the app
 * shell) subscribes; callers just fire `celebrate()`.
 *
 * Reserved for genuine, earned milestones (a buddy evolving, a real level-up) —
 * not routine success toasts — so the burst keeps meaning something.
 */

export type CelebrationKind = 'evolution' | 'milestone' | 'default';

export interface CelebrationOptions {
  kind?: CelebrationKind;
  /** Burst origin in viewport fractions (0–1). Defaults to upper-centre. */
  origin?: { x: number; y: number };
  /** Override the confetti palette. */
  colors?: string[];
}

type Listener = (options: CelebrationOptions) => void;

const listeners = new Set<Listener>();

/** Subscribe to celebrations. Returns an unsubscribe function. */
export function onCelebrate(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Fire a celebration. No-op on the server / before the overlay mounts. */
export function celebrate(options: CelebrationOptions = {}): void {
  for (const fn of listeners) fn(options);
}
