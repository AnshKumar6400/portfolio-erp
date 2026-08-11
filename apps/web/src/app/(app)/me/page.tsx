import { MilestoneWatcher } from '@/components/celebration/milestone-watcher';
import { PetPanel } from '@/components/pet/pet-panel';
import { requireRole } from '@/lib/auth';
import type { BadgeState } from '@/lib/levels';
import { INTERNAL_ROLES } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { getMyProfile } from '@/server/queries/gamification';
import {
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Lock,
  type LucideIcon,
  MessageSquare,
  Receipt,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { QuestsCard } from './_components/quests-card';

export const metadata: Metadata = { title: 'My Profile — Rapid Circuitry' };
export const dynamic = 'force-dynamic';

const BADGE_ICONS: Record<string, LucideIcon> = {
  Sparkles,
  Clock,
  CheckCircle2,
  Receipt,
  TrendingUp,
  MessageSquare,
  Flame,
  Zap,
  ShieldCheck,
};

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'U';

function Ring({
  pct,
  size,
  stroke,
  className,
  trackClass,
}: {
  pct: number;
  size: number;
  stroke: number;
  className: string;
  trackClass: string;
}) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90" width={size} height={size}>
      <title>Progress</title>
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        className={trackClass}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        className={className}
      />
    </svg>
  );
}

function HeatCell({ count, isToday }: { count: number; isToday: boolean }) {
  const tone =
    count === 0
      ? 'bg-muted'
      : count === 1
        ? 'bg-emerald-300'
        : count === 2
          ? 'bg-emerald-500'
          : 'bg-emerald-600';
  return (
    <div
      className={cn(
        'size-4 rounded-[4px]',
        tone,
        isToday && 'ring-2 ring-emerald-500 ring-offset-1',
      )}
      title={`${count} ${count === 1 ? 'action' : 'actions'}`}
    />
  );
}

function BadgeCard({ badge }: { badge: BadgeState }) {
  const Icon = BADGE_ICONS[badge.icon] ?? Star;
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border p-4 text-center transition-all',
        badge.earned
          ? 'border-emerald-200 bg-gradient-to-b from-emerald-50 to-card shadow-card'
          : 'border-border/70 bg-card',
      )}
    >
      <div
        className={cn(
          'mx-auto flex size-12 items-center justify-center rounded-full',
          badge.earned
            ? 'rc-glow-pulse bg-emerald-500 text-white'
            : 'bg-muted text-muted-foreground',
        )}
      >
        {badge.earned ? <Icon className="size-6" /> : <Lock className="size-5" />}
      </div>
      <p
        className={cn(
          'mt-2 text-sm font-semibold',
          badge.earned ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        {badge.name}
      </p>
      <p className="text-[11px] leading-tight text-muted-foreground">{badge.description}</p>
      {!badge.earned && (
        <div className="mt-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-emerald-400"
              style={{ width: `${Math.max(badge.pct, 2)}%` }}
            />
          </div>
          <p className="mt-1 text-[10px] tabular-nums text-muted-foreground">
            {badge.progress}/{badge.target}
          </p>
        </div>
      )}
    </div>
  );
}

export default async function MyProfilePage() {
  const session = await requireRole(INTERNAL_ROLES).catch(() => redirect('/dashboard'));
  void session;

  const p = await getMyProfile();
  if (!p) redirect('/dashboard');

  const maxXp = Math.max(...p.breakdown.map((b) => b.points), 1);

  return (
    <div className="space-y-6">
      <MilestoneWatcher
        level={p.level.level}
        levelName={p.level.name}
        earnedBadges={p.earnedBadges}
        totalBadges={p.badges.length}
      />
      {/* ── Hero ─────────────────────────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0b1322] via-[#0c1424] to-[#0a1120] p-6 text-white shadow-pop sm:p-8">
        <div className="rc-grid-bg pointer-events-none absolute inset-0 opacity-60" />
        <div className="rc-aurora pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-emerald-500/25 blur-3xl" />
        <div className="relative flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex size-16 items-center justify-center rounded-2xl bg-emerald-500/20 text-2xl font-bold text-emerald-300 ring-1 ring-emerald-400/30">
              {initials(p.name)}
            </div>
            <div className="space-y-1">
              <h1 className="text-2xl font-bold tracking-tight">{p.name}</h1>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-200">
                <Trophy className="size-3.5 text-emerald-300" />
                {p.role}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-5">
            <div className="relative size-[120px] shrink-0">
              <Ring
                pct={p.level.pct}
                size={120}
                stroke={9}
                className="stroke-emerald-400 transition-all"
                trackClass="stroke-white/10"
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-emerald-300">
                  Level {p.level.level}
                </span>
                <span className="text-lg font-bold leading-tight">{p.level.name}</span>
              </div>
            </div>
            <div className="space-y-1">
              <p className="text-3xl font-bold tabular-nums">
                {p.xp.toLocaleString('en-IN')}{' '}
                <span className="text-base font-medium text-slate-300">XP</span>
              </p>
              <p className="text-xs text-slate-300">
                {p.level.isMax
                  ? 'Max level reached — legend status 🏆'
                  : `${p.level.toNext?.toLocaleString('en-IN')} XP to ${nextName(p.level.level)}`}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Buddy pet ────────────────────────────────────────────────────────── */}
      <PetPanel
        band={p.transparency.band}
        level={p.level.level}
        streak={p.streak.current}
        xp={p.xp}
        earnedBadges={p.earnedBadges}
        totalBadges={p.badges.length}
      />

      {/* ── Stat trio ────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* Streak + heatmap */}
        <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Activity streak
            </span>
            <Flame
              className={cn(
                'size-5',
                p.streak.current > 0 ? 'rc-glow-pulse text-orange-500' : 'text-muted-foreground',
              )}
            />
          </div>
          <p className="mt-1 text-3xl font-bold tabular-nums text-foreground">
            {p.streak.current}
            <span className="ml-1 text-sm font-medium text-muted-foreground">
              day{p.streak.current === 1 ? '' : 's'}
            </span>
          </p>
          <p className="text-xs text-muted-foreground">Longest: {p.streak.longest} days</p>
          <div className="mt-3 flex items-center gap-1">
            {p.activity.map((c) => (
              <HeatCell key={c.ordinal} count={c.count} isToday={c.isToday} />
            ))}
          </div>
          <p className="mt-1.5 text-[10px] text-muted-foreground">Last 14 days</p>
        </div>

        {/* Transparency */}
        <div className="flex items-center gap-4 rounded-xl border border-border/70 bg-card p-5 shadow-card">
          <div className="relative size-[84px] shrink-0">
            <Ring
              pct={p.transparency.score ?? 0}
              size={84}
              stroke={8}
              className={cn(
                'transition-all',
                (p.transparency.score ?? 0) >= 70
                  ? 'stroke-emerald-500'
                  : (p.transparency.score ?? 0) >= 50
                    ? 'stroke-amber-500'
                    : 'stroke-red-500',
              )}
              trackClass="stroke-muted"
            />
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-xl font-bold tabular-nums text-foreground">
                {p.transparency.score ?? '—'}
              </span>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Transparency
            </p>
            <p className="text-sm font-medium text-foreground">How current your data is</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {p.stats.activeDays} active day{p.stats.activeDays === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        {/* Badges count */}
        <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Badges
            </span>
            <Award className="size-5 text-emerald-600" />
          </div>
          <p className="mt-1 text-3xl font-bold tabular-nums text-foreground">
            {p.earnedBadges}
            <span className="text-sm font-medium text-muted-foreground">/{p.badges.length}</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {p.badges.map((b) => {
              const Icon = BADGE_ICONS[b.icon] ?? Star;
              return (
                <span
                  key={b.key}
                  title={b.name}
                  className={cn(
                    'flex size-7 items-center justify-center rounded-full',
                    b.earned ? 'bg-emerald-500 text-white' : 'bg-muted text-muted-foreground/50',
                  )}
                >
                  <Icon className="size-3.5" />
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Weekly quests ────────────────────────────────────────────────────── */}
      <QuestsCard />

      {/* ── Badges gallery ───────────────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-emerald-600" />
          <h2 className="text-sm font-semibold text-foreground">Achievements</h2>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {p.badges.map((b) => (
            <BadgeCard key={b.key} badge={b} />
          ))}
        </div>
      </div>

      {/* ── XP breakdown ─────────────────────────────────────────────────────── */}
      <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
        <div className="flex items-center gap-2 border-b border-border/70 px-5 py-3">
          <Star className="size-4 text-emerald-600" />
          <h2 className="text-sm font-semibold text-foreground">How you earned your XP</h2>
        </div>
        {p.breakdown.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted-foreground">
            No XP yet — log time, update tasks and close work to start levelling up.
          </p>
        ) : (
          <div className="space-y-3 p-5">
            {p.breakdown.map((l) => (
              <div key={l.key} className="flex items-center gap-2 sm:gap-3">
                <span className="w-24 shrink-0 truncate text-sm text-foreground sm:w-40">
                  {l.label}
                </span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className="rc-bar-grow h-full rounded-full bg-emerald-500"
                    style={{ width: `${Math.max((l.points / maxXp) * 100, 3)}%` }}
                  />
                </div>
                <span className="hidden w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:inline">
                  ×{l.count}
                </span>
                <span className="w-16 shrink-0 text-right text-sm font-semibold tabular-nums text-foreground sm:w-20">
                  {l.points.toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        XP, levels, streaks and badges are computed live from your real contributions — time logged,
        tasks completed, expenses approved, invoices raised and project updates. Nothing is
        self-reported, so the score always reflects genuine, transparent work. Undo work and the XP
        adjusts too.
      </p>
    </div>
  );
}

function nextName(level: number): string {
  const names = ['Operator', 'Driver', 'Specialist', 'Captain', 'Veteran', 'Legend'];
  return names[level - 1] ?? 'the next level';
}
