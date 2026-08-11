import 'server-only';

import { appTask, appTimeEntry } from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { and, eq, gte, notInArray } from 'drizzle-orm';

/**
 * Personal "Transparency Score" — Phase 0 of the gamification strategy
 * (docs/design/gamification-octalysis.md). A truthful, DERIVED mirror of how
 * current the signed-in user's owned records are: are their assigned tasks
 * fresh and on time, and is time being logged? No new tables, no migration —
 * computed live from existing data, so it can never be farmed (it reflects real
 * state, not self-reported points).
 */

const STALE_DAYS = 7;
const DAY_MS = 86_400_000;

const r0 = (n: number): number => Math.round(n);

export type TransparencyBand = 'great' | 'good' | 'slipping' | 'attention' | 'none';

export interface TransparencyDimension {
  key: 'freshness' | 'ontime' | 'timelog';
  label: string;
  score: number;
  weight: number;
  detail: string;
}

export interface Nudge {
  text: string;
  href: string;
  tone: 'amber' | 'red';
}

export interface MyTransparency {
  score: number | null;
  band: TransparencyBand;
  openTasks: number;
  staleTasks: number;
  overdueTasks: number;
  blockedTasks: number;
  loggedToday: boolean;
  daysLoggedThisWeek: number;
  isTimeLogger: boolean;
  dimensions: TransparencyDimension[];
  nudges: Nudge[];
}

const EMPTY: MyTransparency = {
  score: null,
  band: 'none',
  openTasks: 0,
  staleTasks: 0,
  overdueTasks: 0,
  blockedTasks: 0,
  loggedToday: false,
  daysLoggedThisWeek: 0,
  isTimeLogger: false,
  dimensions: [],
  nudges: [],
};

async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

function bandOf(score: number | null): TransparencyBand {
  if (score == null) return 'none';
  if (score >= 85) return 'great';
  if (score >= 70) return 'good';
  if (score >= 50) return 'slipping';
  return 'attention';
}

const dayKey = (d: Date): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

export async function getMyTransparency(): Promise<MyTransparency> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return EMPTY;

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const staleBefore = now.getTime() - STALE_DAYS * DAY_MS;
  const weekAgo = now.getTime() - 7 * DAY_MS;
  const monthAgo = new Date(now.getTime() - 30 * DAY_MS);

  const [taskRows, timeRows] = await Promise.all([
    safe(
      db
        .select({
          lastStatusAt: appTask.lastStatusAt,
          dueDate: appTask.dueDate,
          isBlocked: appTask.isBlocked,
          createdAt: appTask.createdAt,
        })
        .from(appTask)
        .where(
          and(eq(appTask.assigneeId, userId), notInArray(appTask.status, ['done', 'rejected'])),
        ),
      [],
    ),
    safe(
      db
        .select({ date: appTimeEntry.date })
        .from(appTimeEntry)
        .where(and(eq(appTimeEntry.userId, userId), gte(appTimeEntry.date, monthAgo))),
      [],
    ),
  ]);

  // ── Tasks ───────────────────────────────────────────────────────────────────
  const openTasks = taskRows.length;
  let staleTasks = 0;
  let overdueTasks = 0;
  let blockedTasks = 0;
  let dueCount = 0;
  for (const t of taskRows) {
    const basis = t.lastStatusAt ?? t.createdAt;
    if (basis && new Date(basis).getTime() < staleBefore) staleTasks++;
    if (t.isBlocked) blockedTasks++;
    if (t.dueDate) {
      dueCount++;
      if (new Date(t.dueDate).getTime() < startToday.getTime()) overdueTasks++;
    }
  }

  // ── Time logging ─────────────────────────────────────────────────────────────
  const isTimeLogger = timeRows.length > 0;
  const todayKey = dayKey(startToday);
  let loggedToday = false;
  const weekDays = new Set<string>();
  for (const e of timeRows) {
    const d = new Date(e.date);
    const k = dayKey(d);
    if (k === todayKey) loggedToday = true;
    if (d.getTime() >= weekAgo) weekDays.add(k);
  }
  const daysLoggedThisWeek = weekDays.size;

  // ── Dimensions (only the applicable ones count toward the score) ─────────────
  const dimensions: TransparencyDimension[] = [];
  if (openTasks > 0) {
    dimensions.push({
      key: 'freshness',
      label: 'Task freshness',
      score: r0(((openTasks - staleTasks) / openTasks) * 100),
      weight: 0.5,
      detail: `${openTasks - staleTasks}/${openTasks} updated within ${STALE_DAYS}d`,
    });
  }
  if (dueCount > 0) {
    dimensions.push({
      key: 'ontime',
      label: 'On time',
      score: r0(((dueCount - overdueTasks) / dueCount) * 100),
      weight: 0.25,
      detail: `${dueCount - overdueTasks}/${dueCount} not overdue`,
    });
  }
  if (isTimeLogger) {
    dimensions.push({
      key: 'timelog',
      label: 'Time logged',
      score: Math.min(100, r0((daysLoggedThisWeek / 5) * 100)),
      weight: 0.25,
      detail: `${daysLoggedThisWeek}/5 days this week`,
    });
  }

  let score: number | null = null;
  if (dimensions.length > 0) {
    const wsum = dimensions.reduce((s, d) => s + d.weight, 0);
    score = r0(dimensions.reduce((s, d) => s + d.score * d.weight, 0) / wsum);
  }

  // ── Nudges (most actionable first) ───────────────────────────────────────────
  const nudges: Nudge[] = [];
  if (staleTasks > 0)
    nudges.push({
      text: `${staleTasks} task${staleTasks > 1 ? 's' : ''} not updated in a week — add a status note`,
      href: '/my-tasks',
      tone: 'amber',
    });
  if (overdueTasks > 0)
    nudges.push({
      text: `${overdueTasks} task${overdueTasks > 1 ? 's' : ''} overdue`,
      href: '/my-tasks',
      tone: 'red',
    });
  if (blockedTasks > 0)
    nudges.push({
      text: `${blockedTasks} blocked — flag for help`,
      href: '/my-tasks',
      tone: 'amber',
    });
  if (isTimeLogger && !loggedToday)
    nudges.push({ text: "You haven't logged time today", href: '/my-tasks', tone: 'amber' });

  return {
    score,
    band: bandOf(score),
    openTasks,
    staleTasks,
    overdueTasks,
    blockedTasks,
    loggedToday,
    daysLoggedThisWeek,
    isTimeLogger,
    dimensions,
    nudges: nudges.slice(0, 3),
  };
}
