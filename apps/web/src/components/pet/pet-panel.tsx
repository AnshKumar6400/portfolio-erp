'use client';

import { celebrate } from '@/lib/celebrate';
import {
  DEFAULT_PET,
  PET_COLORS,
  PET_COLOR_KEYS,
  PET_STORAGE_KEY,
  PET_VARIANTS,
  type PetChoice,
  type PetColor,
  type PetStage,
  type PetVariant,
  STAGE_LABEL,
  STAGE_ORDER,
  type TransparencyBand,
  hatchMessage,
  moodFromBand,
  nextCosmetic,
  parsePetChoice,
  petEvolution,
  petMessage,
} from '@/lib/pet';
import { cn } from '@/lib/utils';
import { Check, Sparkles, Wand2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { PetSprite } from './pet-sprite';

const VARIANT_DEFAULT_NAMES = new Set(PET_VARIANTS.map((v) => v.defaultName));
const STAGE_KEY = 'rc-pet-stage';

export function PetPanel({
  band,
  level,
  streak,
  xp,
  earnedBadges,
  totalBadges,
}: {
  band: TransparencyBand;
  level: number;
  streak: number;
  xp: number;
  earnedBadges: number;
  totalBadges: number;
}) {
  const uid = useId();
  const [choice, setChoice] = useState<PetChoice>(DEFAULT_PET);
  const [open, setOpen] = useState(false);
  const nameRef = useRef(DEFAULT_PET.name);

  useEffect(() => {
    const c = parsePetChoice(localStorage.getItem(PET_STORAGE_KEY));
    setChoice(c);
    nameRef.current = c.name;
  }, []);

  function persist(next: PetChoice) {
    setChoice(next);
    nameRef.current = next.name;
    try {
      localStorage.setItem(PET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* private mode — keep in memory */
    }
  }

  function pickVariant(variant: PetVariant) {
    const def = PET_VARIANTS.find((v) => v.key === variant);
    // Auto-rename only if the user hasn't set a custom name.
    const name =
      !choice.name.trim() || VARIANT_DEFAULT_NAMES.has(choice.name)
        ? (def?.defaultName ?? choice.name)
        : choice.name;
    persist({ ...choice, variant, name });
  }

  const mood = moodFromBand(band);
  const evo = petEvolution({ level, xp, earnedBadges });
  const energized = streak >= 3;
  const upcoming = nextCosmetic(earnedBadges);

  // Celebrate a real evolution — fire once when the stage advances vs last visit.
  useEffect(() => {
    try {
      const prev = localStorage.getItem(STAGE_KEY);
      const advanced =
        prev &&
        prev !== evo.stage &&
        STAGE_ORDER.indexOf(evo.stage) > STAGE_ORDER.indexOf(prev as PetStage);
      if (advanced) {
        toast.success(`🎉 ${nameRef.current} evolved into ${evo.stageLabel}!`, {
          description:
            evo.stage === 'legend' ? 'Fully grown — legend status.' : 'Keep the momentum going.',
        });
        celebrate({ kind: 'evolution' });
      }
      localStorage.setItem(STAGE_KEY, evo.stage);
    } catch {
      /* ignore storage errors */
    }
  }, [evo.stage, evo.stageLabel]);

  return (
    <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-card">
      <div className="flex flex-col items-center gap-5 p-6 sm:flex-row sm:items-stretch sm:gap-7">
        {/* Pet stage */}
        <div className="relative grid size-36 shrink-0 place-items-center rounded-2xl bg-gradient-to-b from-accent/50 to-card">
          {energized && (
            <div className="rc-glow-pulse pointer-events-none absolute inset-6 rounded-full bg-emerald-400/30 blur-xl" />
          )}
          <div className="rc-bob relative">
            <PetSprite
              variant={choice.variant}
              color={choice.color}
              mood={mood}
              stage={evo.stage}
              cosmetics={evo.cosmetics}
              size={120}
            />
          </div>
        </div>

        {/* Copy + evolution */}
        <div className="flex flex-1 flex-col gap-2.5 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <h2 className="text-xl font-bold tracking-tight text-foreground">{choice.name}</h2>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              {evo.stageLabel}
            </span>
            {energized && (
              <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-600">
                🔥 {streak}-day streak
              </span>
            )}
          </div>

          <p className="text-sm text-muted-foreground">
            {evo.stage === 'egg' ? hatchMessage(choice.name) : petMessage(choice.name, mood)}
          </p>

          <StageTrack stage={evo.stage} />

          {/* Evolution progress */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
              <span className="text-foreground">
                {evo.stage === 'egg'
                  ? 'Make your first contribution to hatch'
                  : evo.nextStage
                    ? `Evolves into ${evo.nextStageLabel}`
                    : 'Fully evolved — legend status 🏆'}
              </span>
              {evo.xpToEvolve != null && (
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {evo.xpToEvolve.toLocaleString('en-IN')} XP to go
                </span>
              )}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${Math.max(evo.pct, evo.stage === 'egg' ? 0 : 3)}%` }}
              />
            </div>
          </div>

          {/* Achievement cosmetics */}
          <p className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-muted-foreground sm:justify-start">
            <Sparkles className="size-3.5 text-amber-500" />
            {evo.cosmetics.length > 0 ? (
              <span>
                Unlocked <span className="font-medium text-foreground">{evo.cosmetics.length}</span>{' '}
                cosmetic
                {evo.cosmetics.length === 1 ? '' : 's'}
              </span>
            ) : (
              <span>Earn badges to unlock cosmetic evolutions</span>
            )}
            {upcoming && (
              <span className="text-muted-foreground/80">
                · next: <span className="font-medium text-foreground">{upcoming.label}</span> at{' '}
                {upcoming.atBadges} badge{upcoming.atBadges === 1 ? '' : 's'} ({earnedBadges}/
                {Math.min(upcoming.atBadges, totalBadges)})
              </span>
            )}
          </p>

          <div>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              <Wand2 className="size-3.5 text-emerald-600" />
              {open ? 'Done customizing' : 'Customize your buddy'}
            </button>
          </div>
        </div>
      </div>

      {open && (
        <div className="space-y-4 border-t border-border/70 bg-accent/20 p-5">
          {/* Variants */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Pick a buddy
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PET_VARIANTS.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => pickVariant(v.key)}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-xl border bg-card p-3 transition-all hover:border-emerald-300',
                    choice.variant === v.key
                      ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                      : 'border-border/70',
                  )}
                >
                  <PetSprite
                    variant={v.key}
                    color={choice.color}
                    mood="content"
                    stage="adult"
                    size={48}
                  />
                  <span className="text-xs font-medium text-foreground">{v.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Colours */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Colour
            </p>
            <div className="flex flex-wrap gap-2">
              {PET_COLOR_KEYS.map((key: PetColor) => (
                <button
                  key={key}
                  type="button"
                  aria-label={PET_COLORS[key].label}
                  onClick={() => persist({ ...choice, color: key })}
                  className={cn(
                    'flex size-8 items-center justify-center rounded-full ring-2 ring-offset-2 transition-all',
                    choice.color === key ? 'ring-foreground/40' : 'ring-transparent',
                  )}
                  style={{ backgroundColor: PET_COLORS[key].base }}
                >
                  {choice.color === key && <Check className="size-4 text-white" />}
                </button>
              ))}
            </div>
          </div>

          {/* Name */}
          <div className="space-y-1">
            <label
              htmlFor={`${uid}-name`}
              className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
            >
              Name
            </label>
            <input
              id={`${uid}-name`}
              value={choice.name}
              maxLength={24}
              onChange={(e) => persist({ ...choice, name: e.target.value })}
              className="h-9 w-full max-w-xs rounded-md border border-border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              placeholder="Name your buddy"
            />
          </div>
          <p className="text-[11px] text-muted-foreground">
            Your buddy's look is saved on this device. Its mood reflects your live transparency
            score, it grows from an egg as you earn XP, and achievements unlock cosmetic evolutions.
            It never gets upset with you — promise.
          </p>
        </div>
      )}
    </section>
  );
}

/** Compact egg → legend timeline with the current stage highlighted. */
function StageTrack({ stage }: { stage: PetStage }) {
  const currentIdx = STAGE_ORDER.indexOf(stage);
  return (
    <ol className="flex items-center gap-1" aria-label="Evolution stages">
      {STAGE_ORDER.map((s, i) => {
        const reached = i <= currentIdx;
        const isCurrent = i === currentIdx;
        return (
          <li key={s} className="flex flex-1 flex-col items-center gap-1">
            <span
              className={cn(
                'h-1.5 w-full rounded-full transition-colors',
                reached ? 'bg-emerald-500' : 'bg-muted',
              )}
            />
            <span
              className={cn(
                'text-[9px] font-medium leading-none',
                isCurrent
                  ? 'text-emerald-700'
                  : reached
                    ? 'text-muted-foreground'
                    : 'text-muted-foreground/50',
              )}
            >
              {STAGE_LABEL[s]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
