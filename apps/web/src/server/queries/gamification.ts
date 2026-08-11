import 'server-only';

import {
  appExpense,
  appKudos,
  appPointsEvent,
  appProjectUpdate,
  appSalesDoc,
  appTask,
  appTimeEntry,
} from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  type BadgeState,
  type ContributionStats,
  type LevelProgress,
  type XpLine,
  computeBadges,
  computeLevel,
  computeXp,
} from '@/lib/levels';
import { type MyTransparency, getMyTransparency } from '@/server/queries/transparency';
import { and, eq, inArray } from 'drizzle-orm';

/**
 * Personal gamification profile — Phase 1 (docs/design/gamification-octalysis.md).
 * XP, level, streaks and badges, all DERIVED from real contributions in the
 * existing tables (time entries, completed tasks, approved expenses, raised
 * invoices, project updates). No ledger, no migration — so it ships now, stays
 * truthful (reflects real state) and claws back automatically when work is undone.
 */

const DAY_MS = 86_400_000;
const TAX_INVOICE = { type: 'tax_invoice', status: 'submitted' } as const;

/** Stable integer per calendar day (local Y/M/D) — DST-safe streak arithmetic. */
const ordinalOf = (d: Date): number =>
  Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);

async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

export interface ActivityCell {
  ordinal: number;
  count: number;
  isToday: boolean;
}

export interface MyProfile {
  name: string;
  role: string;
  xp: number;
  level: LevelProgress;
  breakdown: XpLine[];
  streak: { current: number; longest: number };
  badges: BadgeState[];
  earnedBadges: number;
  /** Last 14 days, oldest → newest. */
  activity: ActivityCell[];
  stats: ContributionStats;
  transparency: MyTransparency;
}

function streaks(days: Set<number>, todayOrd: number): { current: number; longest: number } {
  if (days.size === 0) return { current: 0, longest: 0 };
  const sorted = [...days].sort((a, b) => a - b);
  let longest = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of sorted) {
    run = prev != null && d - prev === 1 ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = d;
  }
  // Current run ends today, or yesterday (so it doesn't break until a full day is missed).
  let cursor = days.has(todayOrd) ? todayOrd : days.has(todayOrd - 1) ? todayOrd - 1 : null;
  let current = 0;
  while (cursor != null && days.has(cursor)) {
    current++;
    cursor--;
  }
  return { current, longest };
}

export async function getMyProfile(): Promise<MyProfile | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const [
    timeRows,
    taskRows,
    expenseRows,
    invoiceRows,
    updateRows,
    kudosRows,
    pointsRows,
    transparency,
  ] = await Promise.all([
    safe(
      db.select({ d: appTimeEntry.date }).from(appTimeEntry).where(eq(appTimeEntry.userId, userId)),
      [],
    ),
    safe(
      db
        .select({ d: appTask.completedAt })
        .from(appTask)
        .where(and(eq(appTask.completedBy, userId), eq(appTask.status, 'done'))),
      [],
    ),
    safe(
      db
        .select({ d: appExpense.createdAt })
        .from(appExpense)
        .where(
          and(
            eq(appExpense.userId, userId),
            inArray(appExpense.status, ['approved', 'reimbursed']),
          ),
        ),
      [],
    ),
    safe(
      db
        .select({ d: appSalesDoc.docDate })
        .from(appSalesDoc)
        .where(
          and(
            eq(appSalesDoc.createdBy, userId),
            eq(appSalesDoc.type, TAX_INVOICE.type),
            eq(appSalesDoc.status, TAX_INVOICE.status),
          ),
        ),
      [],
    ),
    safe(
      db
        .select({ d: appProjectUpdate.createdAt })
        .from(appProjectUpdate)
        .where(eq(appProjectUpdate.authorUserId, userId)),
      [],
    ),
    // Phase 2 — degrade to 0 without migration 0031.
    safe(db.select({ id: appKudos.id }).from(appKudos).where(eq(appKudos.toUserId, userId)), []),
    safe(
      db
        .select({ p: appPointsEvent.points })
        .from(appPointsEvent)
        .where(eq(appPointsEvent.userId, userId)),
      [],
    ),
    getMyTransparency(),
  ]);

  // Activity calendar (counts per day) from every dated contribution.
  const activityCount = new Map<number, number>();
  const bump = (rows: Array<{ d: Date | string | null }>) => {
    for (const r of rows) {
      if (!r.d) continue;
      const ord = ordinalOf(new Date(r.d));
      activityCount.set(ord, (activityCount.get(ord) ?? 0) + 1);
    }
  };
  bump(timeRows);
  bump(taskRows);
  bump(expenseRows);
  bump(invoiceRows);
  bump(updateRows);

  const now = new Date();
  const todayOrd = ordinalOf(now);
  const dayset = new Set(activityCount.keys());
  const { current, longest } = streaks(dayset, todayOrd);

  const bonusPoints = pointsRows.reduce((s, r) => s + (Number(r.p) || 0), 0);
  const stats: ContributionStats = {
    timeEntries: timeRows.length,
    tasksCompleted: taskRows.length,
    expensesApproved: expenseRows.length,
    invoicesCreated: invoiceRows.length,
    projectUpdates: updateRows.length,
    kudosReceived: kudosRows.length,
    bonusPoints,
    currentStreak: current,
    longestStreak: longest,
    activeDays: dayset.size,
    transparencyScore: transparency.score,
  };

  const { total, breakdown } = computeXp(stats);
  const level = computeLevel(total);
  const badges = computeBadges(stats);

  const activity: ActivityCell[] = [];
  for (let i = 13; i >= 0; i--) {
    const ord = todayOrd - i;
    activity.push({ ordinal: ord, count: activityCount.get(ord) ?? 0, isToday: ord === todayOrd });
  }

  return {
    name: session.user.name ?? session.user.email ?? 'You',
    role: (session.user as { role?: string }).role ?? 'team',
    xp: total,
    level,
    breakdown,
    streak: { current, longest },
    badges,
    earnedBadges: badges.filter((b) => b.earned).length,
    activity,
    stats,
    transparency,
  };
}
