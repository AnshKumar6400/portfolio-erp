import { PetSprite } from '@/components/pet/pet-sprite';
import { moodFromBand } from '@/lib/pet';
import { cn } from '@/lib/utils';
import { type CompanyPulse, getCompanyPulse } from '@/server/queries/social';
import { Activity, Users } from 'lucide-react';

type Band = CompanyPulse['band'];

const REACTIONS: Record<Band, string> = {
  great: "The whole team is buzzing — everything's current! ⚡",
  good: 'Looking healthy — keep it up.',
  slipping: 'A few things are going stale across the team.',
  attention: "The team's data needs some love.",
  none: 'No open work to track right now.',
};

/**
 * Company Pulse — a shared, collective team mascot that reflects how current the
 * whole org's work is. Celebratory and gentle, it never singles anyone out and is
 * never punitive: it's a buddy for the team, not a scoreboard. Hidden entirely
 * when there's no open work org-wide, to keep the cockpit clean.
 */
export async function CompanyPulseCard() {
  const pulse = await getCompanyPulse();
  if (pulse.score === null) return null;

  const isGreat = pulse.band === 'great';
  const mood = moodFromBand(pulse.band);

  return (
    <section className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
        {/* Shared company mascot */}
        <div className="relative grid size-32 shrink-0 place-items-center rounded-2xl bg-gradient-to-b from-accent/50 to-card">
          {isGreat && (
            <div
              aria-hidden
              className="rc-glow-pulse absolute size-24 rounded-full bg-emerald-400/40 blur-2xl"
            />
          )}
          <div className="rc-bob relative">
            <PetSprite variant="bot" color="emerald" mood={mood} stage="adult" size={96} />
          </div>
        </div>

        {/* Pulse details */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Activity className="size-3.5 text-emerald-600" />
            Team transparency
          </div>
          <h2 className="text-lg font-bold leading-tight text-foreground">Company pulse</h2>

          <div className="flex items-baseline gap-2 pt-0.5">
            <span className="text-4xl font-bold tabular-nums text-emerald-600">{pulse.score}</span>
            <span className="text-xs font-medium text-muted-foreground">% of tasks current</span>
          </div>

          <p
            className={cn(
              'pt-0.5 text-sm font-medium',
              isGreat ? 'text-emerald-700' : 'text-foreground',
            )}
          >
            {REACTIONS[pulse.band]}
          </p>

          <p className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
            <Users className="size-3.5 shrink-0 text-emerald-600" />
            <span className="tabular-nums">
              {pulse.openTasks} open · {pulse.staleTasks} stale · {pulse.activeContributors} active
              this week
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}
