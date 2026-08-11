import { MiniPet } from '@/components/pet/mini-pet';
import { cn } from '@/lib/utils';
import { getMyProfile } from '@/server/queries/gamification';
import type { TransparencyBand } from '@/server/queries/transparency';
import { Activity, ArrowRight, CheckCircle2, Flame } from 'lucide-react';
import Link from 'next/link';

const BAND: Record<TransparencyBand, { label: string; ring: string; text: string }> = {
  great: { label: 'All current', ring: 'stroke-emerald-500', text: 'text-emerald-600' },
  good: { label: 'Mostly current', ring: 'stroke-emerald-500', text: 'text-emerald-600' },
  slipping: { label: 'Slipping', ring: 'stroke-amber-500', text: 'text-amber-600' },
  attention: { label: 'Needs attention', ring: 'stroke-red-500', text: 'text-red-600' },
  none: { label: '—', ring: 'stroke-slate-300', text: 'text-muted-foreground' },
};

const R = 30;
const CIRC = 2 * Math.PI * R;

function Ring({ score, band }: { score: number; band: TransparencyBand }) {
  const offset = CIRC * (1 - Math.max(0, Math.min(100, score)) / 100);
  return (
    <div className="relative size-[88px] shrink-0">
      <svg viewBox="0 0 80 80" className="size-full -rotate-90">
        <title>Transparency score</title>
        <circle cx="40" cy="40" r={R} className="fill-none stroke-muted" strokeWidth="7" />
        <circle
          cx="40"
          cy="40"
          r={R}
          className={cn('fill-none transition-all', BAND[band].ring)}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={CIRC}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cn('text-2xl font-bold tabular-nums', BAND[band].text)}>{score}</span>
        <span className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
          score
        </span>
      </div>
    </div>
  );
}

/**
 * Personal Transparency + progress widget — Phase 0/1 gamification. Shows how
 * current the signed-in user's owned work is (task freshness, on-time, time
 * logged), their level/XP and streak, with actionable nudges. Rendered only when
 * the user has trackable work.
 */
export async function TransparencyWidget() {
  const p = await getMyProfile();
  if (!p) return null;
  const t = p.transparency;
  if (t.score === null && p.xp === 0) return null; // nothing to show yet

  const band = BAND[t.band];

  return (
    <section className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
      {/* Level + streak strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-accent/30 px-5 py-2.5">
        <div className="flex items-center gap-3 text-sm">
          <MiniPet
            band={t.band}
            level={p.level.level}
            xp={p.xp}
            earnedBadges={p.earnedBadges}
            size={36}
          />
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <span className="flex size-6 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-bold text-white">
              {p.level.level}
            </span>
            {p.level.name}
          </span>
          <span className="text-muted-foreground">
            {p.xp.toLocaleString('en-IN')} XP
            {!p.level.isMax && p.level.toNext != null && (
              <span className="hidden sm:inline">
                {' '}
                · {p.level.toNext.toLocaleString('en-IN')} to next
              </span>
            )}
          </span>
          {p.streak.current > 0 && (
            <span className="inline-flex items-center gap-1 font-medium text-orange-600">
              <Flame className="size-3.5 rc-glow-pulse" />
              {p.streak.current}d
            </span>
          )}
        </div>
        <Link
          href="/me"
          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
        >
          View profile
          <ArrowRight className="size-3.5" />
        </Link>
      </div>

      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
        {/* Score ring + headline */}
        <div className="flex items-center gap-4">
          <Ring score={t.score ?? 0} band={t.band} />
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Activity className="size-3.5 text-emerald-600" />
              My transparency
            </div>
            <p className={cn('text-lg font-bold leading-tight', band.text)}>{band.label}</p>
            <p className="text-xs text-muted-foreground">How current your data is, right now</p>
          </div>
        </div>

        {/* Dimensions */}
        <div className="flex-1 space-y-2 sm:border-l sm:border-border/70 sm:pl-5">
          {t.dimensions.map((d) => (
            <div key={d.key} className="flex items-center gap-3">
              <span className="w-24 shrink-0 text-xs font-medium text-foreground">{d.label}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    'h-full rounded-full',
                    d.score >= 85
                      ? 'bg-emerald-500'
                      : d.score >= 50
                        ? 'bg-amber-500'
                        : 'bg-red-500',
                  )}
                  style={{ width: `${Math.max(d.score, 3)}%` }}
                />
              </div>
              <span className="w-32 shrink-0 text-right text-[11px] text-muted-foreground">
                {d.detail}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Nudges or all-clear */}
      {t.nudges.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border/70 bg-accent/30 px-5 py-3">
          {t.nudges.map((n) => (
            <Link
              key={n.text}
              href={n.href}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-opacity hover:opacity-80',
                n.tone === 'red' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700',
              )}
            >
              <Flame className="size-3.5" />
              {n.text}
              <ArrowRight className="size-3" />
            </Link>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-1.5 border-t border-border/70 bg-emerald-50/60 px-5 py-2.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="size-3.5" />
          Everything you own is current — nice work keeping the team in the loop.
        </div>
      )}
    </section>
  );
}
