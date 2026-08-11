/**
 * Buddy pet model — pure, isomorphic. Powers the customizable "Circuit Buddy"
 * (gamification, Ownership / CD4). The pet's *appearance* (variant, colour, name)
 * is a personal choice stored client-side; its *state* (mood, stage, energy) is
 * derived from the honest Transparency Score / level / streak — so it's a
 * delightful avatar for real data, never a guilt machine. It never dies.
 */

import { LEVELS } from './levels';

export type PetVariant = 'bot' | 'orb' | 'chip' | 'drone';
export type PetColor = 'emerald' | 'sky' | 'violet' | 'amber' | 'rose' | 'slate';
export type PetMood = 'happy' | 'content' | 'sleepy' | 'worried';
/** Growth arc: an unhatched egg grows into a full-fledged buddy as XP climbs. */
export type PetStage = 'egg' | 'baby' | 'teen' | 'adult' | 'legend';
/** Achievement-driven cosmetic evolutions, layered on top of the growth stage. */
export type PetCosmetic = 'spark' | 'wings' | 'bowtie' | 'crown' | 'aura';
export type TransparencyBand = 'great' | 'good' | 'slipping' | 'attention' | 'none';

export interface PetChoice {
  variant: PetVariant;
  color: PetColor;
  name: string;
}

export const PET_STORAGE_KEY = 'rc-pet';
export const MAX_PET_NAME = 24;

export const PET_VARIANTS: Array<{
  key: PetVariant;
  label: string;
  defaultName: string;
  blurb: string;
}> = [
  { key: 'bot', label: 'Bot', defaultName: 'Sparky', blurb: 'A friendly little robot' },
  { key: 'orb', label: 'Spark', defaultName: 'Volt', blurb: 'A glowing energy orb' },
  { key: 'chip', label: 'Chip', defaultName: 'Nano', blurb: 'A plucky microchip' },
  { key: 'drone', label: 'Drone', defaultName: 'Pixel', blurb: 'A buzzing little drone' },
];

export const PET_COLORS: Record<
  PetColor,
  { base: string; dark: string; light: string; label: string }
> = {
  emerald: { base: '#10b981', dark: '#059669', light: '#6ee7b7', label: 'Emerald' },
  sky: { base: '#0ea5e9', dark: '#0284c7', light: '#7dd3fc', label: 'Sky' },
  violet: { base: '#8b5cf6', dark: '#7c3aed', light: '#c4b5fd', label: 'Violet' },
  amber: { base: '#f59e0b', dark: '#d97706', light: '#fcd34d', label: 'Amber' },
  rose: { base: '#f43f5e', dark: '#e11d48', light: '#fda4af', label: 'Rose' },
  slate: { base: '#64748b', dark: '#475569', light: '#cbd5e1', label: 'Slate' },
};

export const PET_COLOR_KEYS = Object.keys(PET_COLORS) as PetColor[];

export const DEFAULT_PET: PetChoice = { variant: 'bot', color: 'emerald', name: 'Sparky' };

const VARIANT_KEYS = new Set<string>(PET_VARIANTS.map((v) => v.key));
const COLOR_KEYS = new Set<string>(PET_COLOR_KEYS);

export function moodFromBand(band: TransparencyBand): PetMood {
  switch (band) {
    case 'great':
      return 'happy';
    case 'good':
      return 'content';
    case 'slipping':
      return 'sleepy';
    case 'attention':
      return 'worried';
    default:
      return 'content';
  }
}

/** Level-only stage (no egg) — kept for compatibility; prefer {@link evolveStage}. */
export function stageFromLevel(level: number): PetStage {
  if (level >= 7) return 'legend';
  if (level >= 5) return 'adult';
  if (level >= 3) return 'teen';
  return 'baby';
}

export const STAGE_LABEL: Record<PetStage, string> = {
  egg: 'Egg',
  baby: 'Hatchling',
  teen: 'Junior',
  adult: 'Pro',
  legend: 'Legend',
};

/** Visual order of the growth arc, egg → legend. */
export const STAGE_ORDER: PetStage[] = ['egg', 'baby', 'teen', 'adult', 'legend'];

/** Relative draw scale per stage — the buddy visibly grows as it evolves. */
export const STAGE_SCALE: Record<PetStage, number> = {
  egg: 0.84,
  baby: 0.72,
  teen: 0.86,
  adult: 1,
  legend: 1.05,
};

const xpFloor = (level: number): number => LEVELS.find((t) => t.level === level)?.minXp ?? 0;

/** XP at which each stage begins. Egg → baby is gated by *hatching* (first XP), not a floor. */
const STAGE_MIN_XP: Record<PetStage, number> = {
  egg: 0,
  baby: 0,
  teen: xpFloor(3),
  adult: xpFloor(5),
  legend: xpFloor(7),
};

/**
 * The buddy's growth stage. Real points (XP → level) grow the body egg → legend;
 * a brand-new buddy with no contributions is still an unhatched egg. Undo work
 * and XP falls, so — like everything else here — it stays honest.
 */
export function evolveStage(level: number, xp: number): PetStage {
  if (xp <= 0) return 'egg';
  if (level >= 7) return 'legend';
  if (level >= 5) return 'adult';
  if (level >= 3) return 'teen';
  return 'baby';
}

/** Cosmetic unlocks, gated purely by achievements (earned badges), cumulative. */
export const COSMETIC_RULES: Array<{ key: PetCosmetic; atBadges: number; label: string }> = [
  { key: 'spark', atBadges: 1, label: 'Spark' },
  { key: 'wings', atBadges: 3, label: 'Wings' },
  { key: 'bowtie', atBadges: 5, label: 'Bow tie' },
  { key: 'crown', atBadges: 7, label: 'Crown' },
  { key: 'aura', atBadges: 9, label: 'Golden aura' },
];

/** Cosmetic evolutions earned for hitting badge milestones. */
export function cosmeticsFromBadges(earnedBadges: number): PetCosmetic[] {
  return COSMETIC_RULES.filter((r) => earnedBadges >= r.atBadges).map((r) => r.key);
}

/** The next cosmetic to unlock, or null once every badge milestone is earned. */
export function nextCosmetic(
  earnedBadges: number,
): { key: PetCosmetic; atBadges: number; label: string } | null {
  return COSMETIC_RULES.find((r) => earnedBadges < r.atBadges) ?? null;
}

export interface PetEvolution {
  stage: PetStage;
  stageLabel: string;
  nextStage: PetStage | null;
  nextStageLabel: string | null;
  /** XP still needed to reach the next stage (null while an egg, and at legend). */
  xpToEvolve: number | null;
  /** 0–100 progress through the current stage toward the next. */
  pct: number;
  cosmetics: PetCosmetic[];
}

/** Full evolution snapshot — growth from points, cosmetics from achievements. */
export function petEvolution(input: {
  level: number;
  xp: number;
  earnedBadges: number;
}): PetEvolution {
  const { level, xp, earnedBadges } = input;
  const stage = evolveStage(level, xp);
  const i = STAGE_ORDER.indexOf(stage);
  const nextStage = i >= 0 && i < STAGE_ORDER.length - 1 ? (STAGE_ORDER[i + 1] as PetStage) : null;

  let xpToEvolve: number | null = null;
  let pct = stage === 'legend' ? 100 : 0;
  // The egg hatches on the first contribution, so it has no XP target.
  if (nextStage && stage !== 'egg') {
    const floor = STAGE_MIN_XP[stage];
    const ceil = STAGE_MIN_XP[nextStage];
    xpToEvolve = Math.max(0, ceil - xp);
    const span = ceil - floor;
    pct = span > 0 ? Math.min(100, Math.max(0, Math.round(((xp - floor) / span) * 100))) : 0;
  }

  return {
    stage,
    stageLabel: STAGE_LABEL[stage],
    nextStage,
    nextStageLabel: nextStage ? STAGE_LABEL[nextStage] : null,
    xpToEvolve,
    pct,
    cosmetics: cosmeticsFromBadges(earnedBadges),
  };
}

/** Friendly nudge shown while the buddy is still an unhatched egg. */
export function hatchMessage(name: string): string {
  return `${name} hasn't hatched yet — log your first bit of work to crack the egg! 🥚`;
}

export function petMessage(name: string, mood: PetMood): string {
  switch (mood) {
    case 'happy':
      return `${name} is buzzing with energy — everything's current! ⚡`;
    case 'content':
      return `${name} is happy — you're keeping things fresh.`;
    case 'sleepy':
      return `${name} is getting sleepy — a few items could use a nudge.`;
    case 'worried':
      return `${name} could use a little attention — let's get current.`;
  }
}

/** Safely parse a stored choice (untrusted localStorage), falling back to defaults. */
export function parsePetChoice(raw: string | null | undefined): PetChoice {
  if (!raw) return DEFAULT_PET;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const variant =
      typeof o.variant === 'string' && VARIANT_KEYS.has(o.variant)
        ? (o.variant as PetVariant)
        : DEFAULT_PET.variant;
    const color =
      typeof o.color === 'string' && COLOR_KEYS.has(o.color)
        ? (o.color as PetColor)
        : DEFAULT_PET.color;
    const name =
      typeof o.name === 'string' && o.name.trim()
        ? o.name.trim().slice(0, MAX_PET_NAME)
        : DEFAULT_PET.name;
    return { variant, color, name };
  } catch {
    return DEFAULT_PET;
  }
}
