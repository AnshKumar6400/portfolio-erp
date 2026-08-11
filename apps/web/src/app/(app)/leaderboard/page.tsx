import { CardGrid } from '@/components/ui/card-grid';
import { requireRole } from '@/lib/auth';
import { INTERNAL_ROLES } from '@/lib/roles';
import { cn } from '@/lib/utils';
import type { LeaderRow, RoleRow } from '@/server/queries/social';
import { getLeaderboard } from '@/server/queries/social';
import { Crown, Medal, Sparkles, Trophy, Users } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AwardBonus } from './_components/award-bonus';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Leaderboard — Rapid Circuitry' };

const xp = (n: number): string => n.toLocaleString('en-IN');

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'U';

const cap = (s: string): string => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : s);

function RoleChip({ role }: { role: string }) {
  return (
    <span className="inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-secondary-foreground">
      {cap(role)}
    </span>
  );
}

function LevelChip({ level, levelName }: { level: number; levelName: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
      <span className="tabular-nums">L{level}</span>
      <span className="font-medium text-emerald-600/90">{levelName}</span>
    </span>
  );
}

// ── Podium ──────────────────────────────────────────────────────────────────

const PODIUM_TONES = {
  gold: {
    ring: 'ring-amber-300',
    glow: 'shadow-[0_0_0_4px_rgba(251,191,36,0.18)]',
    pillar: 'from-amber-100/80 to-amber-50/40 border-amber-200',
    badge: 'bg-amber-400 text-amber-950',
    icon: 'text-amber-500',
    height: 'h-28',
  },
  silver: {
    ring: 'ring-slate-300',
    glow: 'shadow-[0_0_0_4px_rgba(148,163,184,0.16)]',
    pillar: 'from-slate-100/80 to-slate-50/40 border-slate-200',
    badge: 'bg-slate-300 text-slate-800',
    icon: 'text-slate-400',
    height: 'h-20',
  },
  bronze: {
    ring: 'ring-orange-300',
    glow: 'shadow-[0_0_0_4px_rgba(251,146,60,0.16)]',
    pillar: 'from-orange-100/70 to-orange-50/30 border-orange-200',
    badge: 'bg-orange-400 text-orange-950',
    icon: 'text-orange-500',
    height: 'h-16',
  },
} as const;

type PodiumTone = keyof typeof PODIUM_TONES;

function PodiumPlace({
  row,
  tone,
  featured,
}: {
  row: LeaderRow;
  tone: PodiumTone;
  featured?: boolean;
}) {
  const t = PODIUM_TONES[tone];
  return (
    <div className={cn('flex flex-col items-center gap-3', featured && 'sm:-mt-6')}>
      <div className="relative">
        <div
          className={cn(
            'relative grid place-items-center rounded-full bg-gradient-to-b from-card to-secondary/40 font-semibold text-foreground ring-4',
            t.ring,
            t.glow,
            featured
              ? 'size-16 text-lg sm:size-20 sm:text-xl'
              : 'size-14 text-base sm:size-16 sm:text-lg',
          )}
        >
          {initials(row.name)}
          {featured ? (
            <Crown className="-top-5 -translate-x-1/2 absolute left-1/2 size-6 text-amber-500" />
          ) : null}
        </div>
        <span
          className={cn(
            '-bottom-2 -translate-x-1/2 absolute left-1/2 grid size-6 place-items-center rounded-full text-[11px] font-bold tabular-nums shadow-sm ring-2 ring-card',
            t.badge,
          )}
        >
          {row.rank}
        </span>
      </div>

      <div className="flex flex-col items-center gap-1 text-center">
        <span className="max-w-[10rem] truncate font-semibold text-sm text-foreground">
          {row.name}
          {row.isMe ? <span className="ml-1 text-emerald-600">· You</span> : null}
        </span>
        <LevelChip level={row.level} levelName={row.levelName} />
      </div>

      <div
        className={cn(
          'flex w-20 flex-col items-center justify-end rounded-t-xl border-x border-t bg-gradient-to-b px-2 pt-3 pb-2 sm:w-24',
          t.pillar,
          t.height,
        )}
      >
        <Medal className={cn('size-5', t.icon)} />
        <span className="mt-1 font-bold text-sm tabular-nums text-foreground">{xp(row.xp)}</span>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">XP</span>
      </div>
    </div>
  );
}

function Podium({ rows }: { rows: LeaderRow[] }) {
  const first = rows[0];
  const second = rows[1];
  const third = rows[2];
  if (!first) return null;

  return (
    <section className="rounded-xl border border-border/70 bg-card p-6 shadow-card">
      <div className="mb-6 flex items-center gap-2">
        <Trophy className="size-4 text-emerald-600" />
        <h2 className="font-semibold text-foreground text-sm">Top of the team</h2>
      </div>
      <div className="flex items-end justify-center gap-3 sm:gap-8">
        {second ? <PodiumPlace row={second} tone="silver" /> : null}
        <PodiumPlace row={first} tone="gold" featured />
        {third ? <PodiumPlace row={third} tone="bronze" /> : null}
      </div>
    </section>
  );
}

// ── Role rollup ───────────────────────────────────────────────────────────────

function RoleRollup({ byRole }: { byRole: RoleRow[] }) {
  const top = byRole[0];
  return (
    <section className="rounded-xl border border-border/70 bg-card shadow-card">
      <div className="flex items-center gap-2 border-border/60 border-b px-4 py-3">
        <Users className="size-4 text-emerald-600" />
        <h2 className="font-semibold text-foreground text-sm">By team</h2>
      </div>
      <ul className="divide-y divide-border/60">
        {byRole.map((r, i) => {
          const share = top && top.xp > 0 ? Math.round((r.xp / top.xp) * 100) : 0;
          return (
            <li key={r.role} className="flex items-center gap-3 px-4 py-3">
              <span className="w-5 text-center font-semibold text-muted-foreground text-xs tabular-nums">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-foreground text-sm">
                    {cap(r.role)}
                  </span>
                  <span className="font-semibold text-foreground text-sm tabular-nums">
                    {xp(r.xp)}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${Math.max(share, 2)}%` }}
                  />
                </div>
                <span className="mt-1 block text-[11px] text-muted-foreground">
                  {r.members} {r.members === 1 ? 'member' : 'members'}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function LeaderboardPage() {
  const session = await requireRole(INTERNAL_ROLES).catch(() => redirect('/dashboard'));
  const canAward = session.user.role === 'ceo';

  const lb = await getLeaderboard();
  const { rows, byRole, me } = lb;

  const asOf = new Date(lb.generatedAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const totalXp = rows.reduce((sum, r) => sum + r.xp, 0);

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      {/* Header */}
      <header className="space-y-2">
        <p className="font-semibold text-emerald-600 text-xs uppercase tracking-wider">Team</p>
        <h1 className="font-bold text-3xl text-foreground tracking-tight">Leaderboard</h1>
        <p className="text-muted-foreground text-sm">
          Contribution XP across the team · as of {asOf}
        </p>
        <p className="flex items-center gap-1.5 text-muted-foreground text-sm">
          <Sparkles className="size-3.5 text-emerald-500" />
          It&apos;s about contribution, not competition — every fresh update counts.
        </p>
      </header>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-border/70 border-dashed bg-card p-12 text-center shadow-card">
          <Trophy className="mx-auto size-8 text-muted-foreground/50" />
          <h2 className="mt-3 font-semibold text-foreground">No contributions yet</h2>
          <p className="mx-auto mt-1 max-w-sm text-muted-foreground text-sm">
            XP appears here as soon as the team logs time, completes tasks, and ships updates.
          </p>
        </div>
      ) : (
        <>
          {/* Stat strip */}
          <CardGrid cols={3}>
            <StatCard label="Teammates ranked" value={xp(rows.length)} />
            <StatCard label="Total team XP" value={xp(totalXp)} />
            <StatCard
              label="Your rank"
              value={me ? `#${me.rank}` : '—'}
              hint={me ? `${xp(me.xp)} XP` : 'Not ranked yet'}
            />
          </CardGrid>

          {/* Podium */}
          <Podium rows={rows} />

          <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
            {/* Full ranked list */}
            <section className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-border/60 border-b text-[11px] text-muted-foreground uppercase tracking-wide">
                      <th className="px-4 py-2.5 text-left font-medium">Rank</th>
                      <th className="px-4 py-2.5 text-left font-medium">Teammate</th>
                      <th className="px-4 py-2.5 text-left font-medium">Level</th>
                      <th className="px-4 py-2.5 text-right font-medium">XP</th>
                      {canAward ? <th className="px-4 py-2.5 text-right font-medium" /> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {rows.map((row) => (
                      <tr
                        key={row.userId}
                        className={cn(
                          'transition-colors hover:bg-muted/40',
                          row.isMe && 'bg-emerald-50/60 hover:bg-emerald-50',
                        )}
                      >
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              'font-semibold tabular-nums',
                              row.rank <= 3 ? 'text-foreground' : 'text-muted-foreground',
                            )}
                          >
                            {row.rank}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary font-semibold text-[11px] text-secondary-foreground">
                              {initials(row.name)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate font-medium text-foreground">
                                  {row.name}
                                </span>
                                {row.isMe ? (
                                  <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                    You
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-0.5">
                                <RoleChip role={row.role} />
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <LevelChip level={row.level} levelName={row.levelName} />
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-foreground tabular-nums">
                          {xp(row.xp)}
                        </td>
                        {canAward ? (
                          <td className="px-4 py-3 text-right">
                            {row.isMe ? null : <AwardBonus userId={row.userId} name={row.name} />}
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Role rollup */}
            {byRole.length > 0 ? <RoleRollup byRole={byRole} /> : null}
          </div>
        </>
      )}

      <p className="text-[11px] text-muted-foreground leading-relaxed">
        XP is computed live from real contributions — time logged, tasks completed, expenses
        approved, invoices raised, project updates and kudos. It can&apos;t be farmed; undo work and
        it adjusts.
      </p>
    </div>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
      <p className="text-[11px] text-muted-foreground uppercase tracking-wide">{label}</p>
      <p className="mt-1 font-bold text-2xl text-foreground tabular-nums">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
