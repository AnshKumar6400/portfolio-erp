'use client';

import {
  DEFAULT_PET,
  PET_STORAGE_KEY,
  type PetChoice,
  type TransparencyBand,
  cosmeticsFromBadges,
  evolveStage,
  moodFromBand,
  parsePetChoice,
} from '@/lib/pet';
import { useEffect, useState } from 'react';
import { PetSprite } from './pet-sprite';

/** Compact buddy for the dashboard widget — mirrors the user's saved choice + live state. */
export function MiniPet({
  band,
  level,
  xp = 1,
  earnedBadges = 0,
  size = 40,
}: {
  band: TransparencyBand;
  level: number;
  /** Defaults to 1 so existing callers render a hatched buddy, not an egg. */
  xp?: number;
  earnedBadges?: number;
  size?: number;
}) {
  const [choice, setChoice] = useState<PetChoice>(DEFAULT_PET);
  useEffect(() => {
    setChoice(parsePetChoice(localStorage.getItem(PET_STORAGE_KEY)));
  }, []);
  return (
    <span className="rc-bob inline-flex shrink-0">
      <PetSprite
        variant={choice.variant}
        color={choice.color}
        mood={moodFromBand(band)}
        stage={evolveStage(level, xp)}
        cosmetics={cosmeticsFromBadges(earnedBadges)}
        size={size}
      />
    </span>
  );
}
