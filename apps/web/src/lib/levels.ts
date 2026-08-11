/**
 * Gamification scoring — pure, isomorphic. Levels, XP weights and badge
 * definitions for Phase 1 (docs/design/gamification-octalysis.md). XP is DERIVED
 * from real, observed contributions (no self-reported points), so the maths here
 * is deterministic and shared by the query layer and unit tests.
 */

export interface ContributionStats {
  timeEntries: number;
  tasksCompleted: number;
  expensesApproved: number;
  invoicesCreated: number;
  projectUpdates: number;
  /** Kudos received from teammates (Phase 2). */
  kudosReceived: number;
  /** Sum of stored bonus/manual points (Phase 2 ledger). */
  bonusPoints: number;
  currentStreak: number;
  longestStreak: number;
  activeDays: number;
  /** Live Phase-0 transparency score, 0–100 or null. */
  transparencyScore: number | null;
}

/** XP awarded per qualifying existing row — outcome-weighted toward closed loops. */
export const XP_WEIGHTS = {
  timeEntry: 5,
  taskCompleted: 10,
  expenseApproved: 8,
  invoiceCreated: 12,
  projectUpdate: 10,
  kudosReceived: 15,
} as const;

export interface XpLine {
  key: string;
  label: string;
  count: number;
  points: number;
}

const XP_LABELS: Record<keyof typeof XP_WEIGHTS, string> = {
  timeEntry: 'Time logged',
  taskCompleted: 'Tasks completed',
  expenseApproved: 'Expenses approved',
  invoiceCreated: 'Invoices raised',
  projectUpdate: 'Project updates',
  kudosReceived: 'Kudos received',
};

export function computeXp(s: ContributionStats): { total: number; breakdown: XpLine[] } {
  const counts: Record<keyof typeof XP_WEIGHTS, number> = {
    timeEntry: s.timeEntries,
    taskCompleted: s.tasksCompleted,
    expenseApproved: s.expensesApproved,
    invoiceCreated: s.invoicesCreated,
    projectUpdate: s.projectUpdates,
    kudosReceived: s.kudosReceived,
  };
  const breakdown: XpLine[] = (Object.keys(XP_WEIGHTS) as Array<keyof typeof XP_WEIGHTS>)
    .map((key) => ({
      key,
      label: XP_LABELS[key],
      count: counts[key],
      points: counts[key] * XP_WEIGHTS[key],
    }))
    .filter((l) => l.count > 0);
  if (s.bonusPoints > 0) {
    breakdown.push({ key: 'bonus', label: 'Bonus awards', count: 1, points: s.bonusPoints });
  }
  breakdown.sort((a, b) => b.points - a.points);
  const total = breakdown.reduce((sum, l) => sum + l.points, 0);
  return { total, breakdown };
}

export interface LevelTier {
  level: number;
  name: string;
  minXp: number;
}

export const LEVELS: LevelTier[] = [
  { level: 1, name: 'Contributor', minXp: 0 },
  { level: 2, name: 'Operator', minXp: 250 },
  { level: 3, name: 'Driver', minXp: 750 },
  { level: 4, name: 'Specialist', minXp: 1600 },
  { level: 5, name: 'Captain', minXp: 3000 },
  { level: 6, name: 'Veteran', minXp: 5500 },
  { level: 7, name: 'Legend', minXp: 9000 },
];

export interface LevelProgress {
  level: number;
  name: string;
  xp: number;
  currentMin: number;
  nextMin: number | null;
  /** XP earned into the current level. */
  intoLevel: number;
  /** XP span of the current level (null at max). */
  span: number | null;
  /** 0–100 progress to the next level (100 at max). */
  pct: number;
  /** XP remaining to the next level (null at max). */
  toNext: number | null;
  isMax: boolean;
}

export function computeLevel(xp: number): LevelProgress {
  const x = Math.max(0, Math.floor(xp));
  let tier: LevelTier = LEVELS[0] as LevelTier;
  for (const t of LEVELS) if (x >= t.minXp) tier = t;
  const next = LEVELS.find((t) => t.minXp > tier.minXp) ?? null;
  const intoLevel = x - tier.minXp;
  const span = next ? next.minXp - tier.minXp : null;
  return {
    level: tier.level,
    name: tier.name,
    xp: x,
    currentMin: tier.minXp,
    nextMin: next ? next.minXp : null,
    intoLevel,
    span,
    pct: span ? Math.min(100, Math.round((intoLevel / span) * 100)) : 100,
    toNext: next ? next.minXp - x : null,
    isMax: next == null,
  };
}

export interface BadgeDef {
  key: string;
  name: string;
  description: string;
  /** lucide icon name resolved by the UI. */
  icon: string;
  metric: (s: ContributionStats) => number;
  target: number;
}

export const BADGES: BadgeDef[] = [
  {
    key: 'first_steps',
    name: 'First Steps',
    description: 'Made your first contribution',
    icon: 'Sparkles',
    metric: (s) => s.activeDays,
    target: 1,
  },
  {
    key: 'timekeeper',
    name: 'Timekeeper',
    description: 'Logged time 20 times',
    icon: 'Clock',
    metric: (s) => s.timeEntries,
    target: 20,
  },
  {
    key: 'closer',
    name: 'Closer',
    description: 'Completed 10 tasks',
    icon: 'CheckCircle2',
    metric: (s) => s.tasksCompleted,
    target: 10,
  },
  {
    key: 'receipt_hawk',
    name: 'Receipt Hawk',
    description: '10 expenses filed & approved',
    icon: 'Receipt',
    metric: (s) => s.expensesApproved,
    target: 10,
  },
  {
    key: 'rainmaker',
    name: 'Rainmaker',
    description: 'Raised 10 invoices',
    icon: 'TrendingUp',
    metric: (s) => s.invoicesCreated,
    target: 10,
  },
  {
    key: 'communicator',
    name: 'Communicator',
    description: 'Posted 10 project updates',
    icon: 'MessageSquare',
    metric: (s) => s.projectUpdates,
    target: 10,
  },
  {
    key: 'on_fire',
    name: 'On Fire',
    description: '7-day activity streak',
    icon: 'Flame',
    metric: (s) => s.longestStreak,
    target: 7,
  },
  {
    key: 'unstoppable',
    name: 'Unstoppable',
    description: '30-day activity streak',
    icon: 'Zap',
    metric: (s) => s.longestStreak,
    target: 30,
  },
  {
    key: 'crystal_clear',
    name: 'Crystal Clear',
    description: 'Transparency score of 90+',
    icon: 'ShieldCheck',
    metric: (s) => s.transparencyScore ?? 0,
    target: 90,
  },
];

export interface BadgeState {
  key: string;
  name: string;
  description: string;
  icon: string;
  earned: boolean;
  progress: number;
  target: number;
  pct: number;
}

export function computeBadges(s: ContributionStats): BadgeState[] {
  return BADGES.map((b) => {
    const raw = b.metric(s);
    const progress = Math.min(raw, b.target);
    return {
      key: b.key,
      name: b.name,
      description: b.description,
      icon: b.icon,
      earned: raw >= b.target,
      progress,
      target: b.target,
      pct: Math.min(100, Math.round((raw / b.target) * 100)),
    };
  });
}
