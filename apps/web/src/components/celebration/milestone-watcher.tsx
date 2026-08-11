'use client';

import { celebrate } from '@/lib/celebrate';
import { useEffect } from 'react';
import { toast } from 'sonner';

/**
 * Invisible milestone detector. Compares the live values against what this
 * device last saw and fires a confetti celebration the moment one advances —
 * a level-up, completing the full badge set, or clearing every weekly quest.
 * Each milestone is guarded by localStorage so it celebrates the *transition*
 * once, never on every page load, and never on a clawback (values going down).
 * Acts only on the props it's given, so it can be mounted wherever the data
 * happens to live.
 */
export function MilestoneWatcher({
  level,
  levelName,
  earnedBadges,
  totalBadges,
  questsCompleted,
  questsTotal,
}: {
  level?: number;
  levelName?: string;
  earnedBadges?: number;
  totalBadges?: number;
  questsCompleted?: number;
  questsTotal?: number;
}) {
  useEffect(() => {
    try {
      // ── Level up ──────────────────────────────────────────────────────────
      if (typeof level === 'number') {
        const raw = localStorage.getItem('rc-ms-level');
        const prev = raw == null ? null : Number(raw);
        if (prev != null && Number.isFinite(prev) && level > prev) {
          toast.success(`⭐ Level up! You're now ${levelName ?? `Level ${level}`} (Lv ${level}).`);
          celebrate({ kind: 'milestone' });
        }
        localStorage.setItem('rc-ms-level', String(level));
      }

      // ── Full badge set ────────────────────────────────────────────────────
      if (typeof earnedBadges === 'number' && typeof totalBadges === 'number' && totalBadges > 0) {
        const raw = localStorage.getItem('rc-ms-badges');
        const prev = raw == null ? null : Number(raw);
        if (
          prev != null &&
          Number.isFinite(prev) &&
          earnedBadges > prev &&
          earnedBadges >= totalBadges
        ) {
          toast.success('🏅 Every badge earned — the full set is complete!');
          celebrate({ kind: 'milestone' });
        }
        localStorage.setItem('rc-ms-badges', String(earnedBadges));
      }

      // ── All weekly quests cleared ─────────────────────────────────────────
      if (
        typeof questsCompleted === 'number' &&
        typeof questsTotal === 'number' &&
        questsTotal > 0
      ) {
        const done = questsCompleted >= questsTotal;
        const prev = localStorage.getItem('rc-ms-quests'); // 'done' | 'open' | null
        if (done && prev != null && prev !== 'done') {
          toast.success('🎯 All weekly quests cleared — beautiful work!');
          celebrate({ kind: 'milestone' });
        }
        // Reset to 'open' when not complete so it can celebrate again next week.
        localStorage.setItem('rc-ms-quests', done ? 'done' : 'open');
      }
    } catch {
      /* private mode / storage disabled — skip silently */
    }
  }, [level, levelName, earnedBadges, totalBadges, questsCompleted, questsTotal]);

  return null;
}
