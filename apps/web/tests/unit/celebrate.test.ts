import { celebrate, onCelebrate } from '@/lib/celebrate';
import { describe, expect, it, vi } from 'vitest';

describe('celebrate bus', () => {
  it('delivers options to subscribers', () => {
    const fn = vi.fn();
    const off = onCelebrate(fn);
    celebrate({ kind: 'evolution' });
    expect(fn).toHaveBeenCalledWith({ kind: 'evolution' });
    off();
  });

  it('defaults to an empty options object', () => {
    const fn = vi.fn();
    const off = onCelebrate(fn);
    celebrate();
    expect(fn).toHaveBeenCalledWith({});
    off();
  });

  it('stops delivering after unsubscribe', () => {
    const fn = vi.fn();
    const off = onCelebrate(fn);
    off();
    celebrate({ kind: 'milestone' });
    expect(fn).not.toHaveBeenCalled();
  });

  it('fans out to multiple subscribers', () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = onCelebrate(a);
    const offB = onCelebrate(b);
    celebrate({ kind: 'default' });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    offA();
    offB();
  });
});
