import {
  COSMETIC_RULES,
  DEFAULT_PET,
  cosmeticsFromBadges,
  evolveStage,
  moodFromBand,
  nextCosmetic,
  parsePetChoice,
  petEvolution,
  petMessage,
  stageFromLevel,
} from '@/lib/pet';
import { describe, expect, it } from 'vitest';

describe('moodFromBand', () => {
  it('maps transparency bands to friendly moods (never sad/dying)', () => {
    expect(moodFromBand('great')).toBe('happy');
    expect(moodFromBand('good')).toBe('content');
    expect(moodFromBand('slipping')).toBe('sleepy');
    expect(moodFromBand('attention')).toBe('worried');
    expect(moodFromBand('none')).toBe('content');
  });
});

describe('stageFromLevel', () => {
  it('evolves with level', () => {
    expect(stageFromLevel(1)).toBe('baby');
    expect(stageFromLevel(3)).toBe('teen');
    expect(stageFromLevel(5)).toBe('adult');
    expect(stageFromLevel(7)).toBe('legend');
    expect(stageFromLevel(99)).toBe('legend');
  });
});

describe('evolveStage', () => {
  it('is an unhatched egg until the first contribution', () => {
    expect(evolveStage(1, 0)).toBe('egg');
    expect(evolveStage(7, 0)).toBe('egg'); // no XP → still an egg, regardless of level
  });

  it('hatches and grows with XP/level once contributing', () => {
    expect(evolveStage(1, 10)).toBe('baby');
    expect(evolveStage(2, 300)).toBe('baby');
    expect(evolveStage(3, 800)).toBe('teen');
    expect(evolveStage(5, 3200)).toBe('adult');
    expect(evolveStage(7, 9999)).toBe('legend');
  });
});

describe('cosmeticsFromBadges', () => {
  it('unlocks nothing with no badges', () => {
    expect(cosmeticsFromBadges(0)).toEqual([]);
  });

  it('unlocks cumulative cosmetics at badge milestones', () => {
    expect(cosmeticsFromBadges(1)).toContain('spark');
    expect(cosmeticsFromBadges(3)).toEqual(['spark', 'wings']);
    expect(cosmeticsFromBadges(9)).toEqual(COSMETIC_RULES.map((r) => r.key));
  });

  it('points to the next cosmetic to earn, then nothing at the top', () => {
    expect(nextCosmetic(0)?.key).toBe('spark');
    expect(nextCosmetic(1)?.key).toBe('wings');
    expect(nextCosmetic(9)).toBeNull();
  });
});

describe('petEvolution', () => {
  it('an egg has no XP target — it hatches on first contribution', () => {
    const e = petEvolution({ level: 1, xp: 0, earnedBadges: 0 });
    expect(e.stage).toBe('egg');
    expect(e.nextStage).toBe('baby');
    expect(e.xpToEvolve).toBeNull();
    expect(e.cosmetics).toEqual([]);
  });

  it('reports XP remaining and progress toward the next stage', () => {
    const e = petEvolution({ level: 2, xp: 250, earnedBadges: 1 });
    expect(e.stage).toBe('baby');
    expect(e.nextStage).toBe('teen');
    expect(e.xpToEvolve).toBe(500); // teen starts at 750
    expect(e.pct).toBeGreaterThan(0);
    expect(e.cosmetics).toContain('spark');
  });

  it('is fully evolved at legend', () => {
    const e = petEvolution({ level: 7, xp: 12000, earnedBadges: 9 });
    expect(e.stage).toBe('legend');
    expect(e.nextStage).toBeNull();
    expect(e.xpToEvolve).toBeNull();
    expect(e.pct).toBe(100);
  });
});

describe('petMessage', () => {
  it('is encouraging, never punitive', () => {
    expect(petMessage('Sparky', 'happy')).toContain('Sparky');
    expect(petMessage('Sparky', 'worried')).not.toMatch(/die|dead|fail|lazy/i);
  });
});

describe('parsePetChoice', () => {
  it('returns defaults for empty/garbage input', () => {
    expect(parsePetChoice(null)).toEqual(DEFAULT_PET);
    expect(parsePetChoice('not json')).toEqual(DEFAULT_PET);
    expect(parsePetChoice('{}')).toEqual(DEFAULT_PET);
  });

  it('accepts a valid choice', () => {
    const c = parsePetChoice(JSON.stringify({ variant: 'drone', color: 'violet', name: 'Pixel' }));
    expect(c).toEqual({ variant: 'drone', color: 'violet', name: 'Pixel' });
  });

  it('rejects unknown variant/color and over-long names', () => {
    const c = parsePetChoice(
      JSON.stringify({ variant: 'dragon', color: 'neon', name: 'x'.repeat(80) }),
    );
    expect(c.variant).toBe(DEFAULT_PET.variant);
    expect(c.color).toBe(DEFAULT_PET.color);
    expect(c.name.length).toBeLessThanOrEqual(24);
  });
});
