import 'server-only';

import {
  appExpense,
  appKudos,
  appPointsEvent,
  appProjectUpdate,
  appSalesDoc,
  appTask,
  appTimeEntry,
  users,
} from '@/db/schema';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
import { type ContributionStats, computeLevel, computeXp } from '@/lib/levels';
import { type QuestContext, type QuestState, computeQuests } from '@/lib/quests';
import { getMyTransparency } from '@/server/queries/transparency';
import { and, desc, eq, gte, inArray, notInArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

const DAY_MS = 86_400_000;
const TAX_INVOICE = { type: 'tax_invoice', status: 'submitted' } as const;

const num = (v: string | number | null | undefined): number =>
  v == null ? 0 : typeof v === 'number' ? v : Number.parseFloat(v) || 0;

async function safe<T>(q: PromiseLike<T[]>, fallback: T[]): Promise<T[]> {
  try {
    return await q;
  } catch {
    return fallback;
  }
}

const zeroStats = (over: Partial<ContributionStats>): ContributionStats => ({
  timeEntries: 0,
  tasksCompleted: 0,
  expensesApproved: 0,
  invoicesCreated: 0,
  projectUpdates: 0,
  kudosReceived: 0,
  bonusPoints: 0,
  currentStreak: 0,
  longestStreak: 0,
  activeDays: 0,
  transparencyScore: null,
  ...over,
});

// ── Leaderboard ───────────────────────────────────────────────────────────────

export interface LeaderRow {
  userId: string;
  name: string;
  role: string;
  xp: number;
  level: number;
  levelName: string;
  rank: number;
  isMe: boolean;
}

export interface RoleRow {
  role: string;
  xp: number;
  members: number;
}

export interface Leaderboard {
  generatedAt: string;
  rows: LeaderRow[];
  byRole: RoleRow[];
  me: LeaderRow | null;
}

export async function getLeaderboard(): Promise<Leaderboard> {
  const session = await auth();
  const orgId = session?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const meId = session?.user?.id ?? null;

  const [orgUsers, timeAgg, taskAgg, expenseAgg, invoiceAgg, updateAgg, kudosAgg, bonusAgg] =
    await Promise.all([
      safe(
        db
          .select({ id: users.id, name: users.name, role: users.role })
          .from(users)
          .where(eq(users.orgId, orgId)),
        [],
      ),
      safe(
        db
          .select({ u: appTimeEntry.userId, c: sql<string>`count(*)` })
          .from(appTimeEntry)
          .groupBy(appTimeEntry.userId),
        [],
      ),
      safe(
        db
          .select({ u: appTask.completedBy, c: sql<string>`count(*)` })
          .from(appTask)
          .where(eq(appTask.status, 'done'))
          .groupBy(appTask.completedBy),
        [],
      ),
      safe(
        db
          .select({ u: appExpense.userId, c: sql<string>`count(*)` })
          .from(appExpense)
          .where(inArray(appExpense.status, ['approved', 'reimbursed']))
          .groupBy(appExpense.userId),
        [],
      ),
      safe(
        db
          .select({ u: appSalesDoc.createdBy, c: sql<string>`count(*)` })
          .from(appSalesDoc)
          .where(
            and(
              eq(appSalesDoc.orgId, orgId),
              eq(appSalesDoc.type, TAX_INVOICE.type),
              eq(appSalesDoc.status, TAX_INVOICE.status),
            ),
          )
          .groupBy(appSalesDoc.createdBy),
        [],
      ),
      safe(
        db
          .select({ u: appProjectUpdate.authorUserId, c: sql<string>`count(*)` })
          .from(appProjectUpdate)
          .groupBy(appProjectUpdate.authorUserId),
        [],
      ),
      safe(
        db
          .select({ u: appKudos.toUserId, c: sql<string>`count(*)` })
          .from(appKudos)
          .groupBy(appKudos.toUserId),
        [],
      ),
      safe(
        db
          .select({ u: appPointsEvent.userId, c: sql<string>`coalesce(sum(points),0)` })
          .from(appPointsEvent)
          .groupBy(appPointsEvent.userId),
        [],
      ),
    ]);

  const toMap = (rows: Array<{ u: string | null; c: string }>): Map<string, number> => {
    const m = new Map<string, number>();
    for (const r of rows) if (r.u) m.set(r.u, num(r.c));
    return m;
  };
  const time = toMap(timeAgg);
  const tasks = toMap(taskAgg);
  const expenses = toMap(expenseAgg);
  const invoices = toMap(invoiceAgg);
  const updates = toMap(updateAgg);
  const kudos = toMap(kudosAgg);
  const bonus = toMap(bonusAgg);

  const scored = orgUsers.map((u) => {
    const stats = zeroStats({
      timeEntries: time.get(u.id) ?? 0,
      tasksCompleted: tasks.get(u.id) ?? 0,
      expensesApproved: expenses.get(u.id) ?? 0,
      invoicesCreated: invoices.get(u.id) ?? 0,
      projectUpdates: updates.get(u.id) ?? 0,
      kudosReceived: kudos.get(u.id) ?? 0,
      bonusPoints: bonus.get(u.id) ?? 0,
    });
    const xp = computeXp(stats).total;
    const lvl = computeLevel(xp);
    return {
      userId: u.id,
      name: u.name ?? 'Teammate',
      role: u.role,
      xp,
      level: lvl.level,
      levelName: lvl.name,
    };
  });

  scored.sort((a, b) => b.xp - a.xp);
  const rows: LeaderRow[] = scored.map((s, i) => ({ ...s, rank: i + 1, isMe: s.userId === meId }));

  const roleMap = new Map<string, { xp: number; members: number }>();
  for (const r of rows) {
    const cur = roleMap.get(r.role) ?? { xp: 0, members: 0 };
    cur.xp += r.xp;
    cur.members += 1;
    roleMap.set(r.role, cur);
  }
  const byRole: RoleRow[] = [...roleMap.entries()]
    .map(([role, v]) => ({ role, xp: v.xp, members: v.members }))
    .sort((a, b) => b.xp - a.xp);

  return {
    generatedAt: new Date().toISOString(),
    rows,
    byRole,
    me: rows.find((r) => r.isMe) ?? null,
  };
}

// ── Weekly quests ─────────────────────────────────────────────────────────────

export async function getMyQuests(): Promise<{ quests: QuestState[] }> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { quests: [] };

  const weekAgo = new Date(Date.now() - 7 * DAY_MS);
  const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

  const [timeRows, taskRows, updateRows, kudosRows, transparency] = await Promise.all([
    safe(
      db
        .select({ d: appTimeEntry.date })
        .from(appTimeEntry)
        .where(and(eq(appTimeEntry.userId, userId), gte(appTimeEntry.date, weekAgo))),
      [],
    ),
    safe(
      db
        .select({ id: appTask.id })
        .from(appTask)
        .where(
          and(
            eq(appTask.completedBy, userId),
            eq(appTask.status, 'done'),
            gte(appTask.completedAt, weekAgo),
          ),
        ),
      [],
    ),
    safe(
      db
        .select({ id: appProjectUpdate.id })
        .from(appProjectUpdate)
        .where(
          and(eq(appProjectUpdate.authorUserId, userId), gte(appProjectUpdate.createdAt, weekAgo)),
        ),
      [],
    ),
    safe(
      db
        .select({ id: appKudos.id })
        .from(appKudos)
        .where(and(eq(appKudos.fromUserId, userId), gte(appKudos.createdAt, weekAgo))),
      [],
    ),
    getMyTransparency(),
  ]);

  const days = new Set(timeRows.map((r) => dayKey(new Date(r.d))));
  const ctx: QuestContext = {
    daysLoggedThisWeek: days.size,
    tasksCompletedThisWeek: taskRows.length,
    staleTasks: transparency.staleTasks,
    openTasks: transparency.openTasks,
    projectUpdatesThisWeek: updateRows.length,
    kudosGivenThisWeek: kudosRows.length,
  };
  return { quests: computeQuests(ctx) };
}

// ── Kudos feed ────────────────────────────────────────────────────────────────

export interface KudosItem {
  id: string;
  fromName: string;
  toName: string;
  message: string | null;
  createdAt: string;
}

export async function getKudosFeed(limit = 20): Promise<KudosItem[]> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const fromU = alias(users, 'from_u');
  const toU = alias(users, 'to_u');
  const rows = await safe(
    db
      .select({
        id: appKudos.id,
        message: appKudos.message,
        createdAt: appKudos.createdAt,
        fromName: fromU.name,
        toName: toU.name,
      })
      .from(appKudos)
      .leftJoin(fromU, eq(appKudos.fromUserId, fromU.id))
      .leftJoin(toU, eq(appKudos.toUserId, toU.id))
      .where(eq(appKudos.orgId, orgId))
      .orderBy(desc(appKudos.createdAt))
      .limit(limit),
    [],
  );
  return rows.map((r) => ({
    id: r.id,
    fromName: r.fromName ?? 'Teammate',
    toName: r.toName ?? 'Teammate',
    message: r.message,
    createdAt: (r.createdAt instanceof Date ? r.createdAt : new Date(r.createdAt)).toISOString(),
  }));
}

// ── Teammates (for the kudos picker) ──────────────────────────────────────────

export interface Teammate {
  id: string;
  name: string;
  role: string;
}

export async function getTeammates(): Promise<Teammate[]> {
  const session = await auth();
  const orgId = session?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const meId = session?.user?.id ?? '';
  const rows = await safe(
    db
      .select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .where(eq(users.orgId, orgId)),
    [],
  );
  return rows
    .filter((r) => r.id !== meId)
    .map((r) => ({ id: r.id, name: r.name ?? 'Teammate', role: r.role }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ── Company pulse (team mascot) ───────────────────────────────────────────────

export interface CompanyPulse {
  score: number | null;
  band: 'great' | 'good' | 'slipping' | 'attention' | 'none';
  openTasks: number;
  staleTasks: number;
  activeContributors: number;
  generatedAt: string;
}

export async function getCompanyPulse(): Promise<CompanyPulse> {
  const orgId = (await auth())?.user?.orgId ?? '00000000-0000-0000-0000-000000000000';
  const now = Date.now();
  const staleBefore = now - 7 * DAY_MS;
  const weekAgo = new Date(now - 7 * DAY_MS);

  const [taskRows, contributorRows] = await Promise.all([
    safe(
      db
        .select({ lastStatusAt: appTask.lastStatusAt, createdAt: appTask.createdAt })
        .from(appTask)
        .where(and(eq(appTask.orgId, orgId), notInArray(appTask.status, ['done', 'rejected']))),
      [],
    ),
    safe(
      db
        .select({ u: appTimeEntry.userId })
        .from(appTimeEntry)
        .where(gte(appTimeEntry.date, weekAgo))
        .groupBy(appTimeEntry.userId),
      [],
    ),
  ]);

  const openTasks = taskRows.length;
  let staleTasks = 0;
  for (const t of taskRows) {
    const basis = t.lastStatusAt ?? t.createdAt;
    if (basis && new Date(basis).getTime() < staleBefore) staleTasks++;
  }
  const score = openTasks > 0 ? Math.round(((openTasks - staleTasks) / openTasks) * 100) : null;
  const band =
    score == null
      ? 'none'
      : score >= 85
        ? 'great'
        : score >= 70
          ? 'good'
          : score >= 50
            ? 'slipping'
            : 'attention';

  return {
    score,
    band,
    openTasks,
    staleTasks,
    activeContributors: contributorRows.length,
    generatedAt: new Date().toISOString(),
  };
}
