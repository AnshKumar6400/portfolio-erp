/**
 * Weekly quests — pure, isomorphic. Definitions + progress maths for the
 * gamification quest board (Phase 2). Progress is DERIVED from this week's real
 * activity (no claim, no storage) — completing a quest is just hitting a goal
 * with the work you already do, so it can't be farmed.
 */

export interface QuestContext {
  daysLoggedThisWeek: number;
  tasksCompletedThisWeek: number;
  staleTasks: number;
  openTasks: number;
  projectUpdatesThisWeek: number;
  kudosGivenThisWeek: number;
}

export interface QuestDef {
  key: string;
  title: string;
  description: string;
  icon: string;
  target: number;
  reward: number;
  metric: (c: QuestContext) => number;
  /** Some quests only make sense when there's something to do (e.g. has tasks). */
  applies?: (c: QuestContext) => boolean;
}

export const QUESTS: QuestDef[] = [
  {
    key: 'time_tracker',
    title: 'Time Tracker',
    description: 'Log time on 4 days this week',
    icon: 'Clock',
    target: 4,
    reward: 40,
    metric: (c) => c.daysLoggedThisWeek,
  },
  {
    key: 'fresh_board',
    title: 'Fresh Board',
    description: 'Keep every task up to date (no stale tasks)',
    icon: 'Sparkles',
    target: 1,
    reward: 30,
    metric: (c) => (c.openTasks > 0 && c.staleTasks === 0 ? 1 : 0),
    applies: (c) => c.openTasks > 0,
  },
  {
    key: 'closer',
    title: 'Closer',
    description: 'Complete 3 tasks this week',
    icon: 'CheckCircle2',
    target: 3,
    reward: 45,
    metric: (c) => c.tasksCompletedThisWeek,
  },
  {
    key: 'communicator',
    title: 'Communicator',
    description: 'Post a project update this week',
    icon: 'MessageSquare',
    target: 1,
    reward: 25,
    metric: (c) => c.projectUpdatesThisWeek,
  },
  {
    key: 'team_player',
    title: 'Team Player',
    description: 'Give kudos to a teammate this week',
    icon: 'Heart',
    target: 1,
    reward: 20,
    metric: (c) => c.kudosGivenThisWeek,
  },
];

export interface QuestState {
  key: string;
  title: string;
  description: string;
  icon: string;
  target: number;
  reward: number;
  progress: number;
  pct: number;
  complete: boolean;
}

export function computeQuests(c: QuestContext): QuestState[] {
  return QUESTS.filter((q) => (q.applies ? q.applies(c) : true)).map((q) => {
    const raw = q.metric(c);
    const progress = Math.min(raw, q.target);
    return {
      key: q.key,
      title: q.title,
      description: q.description,
      icon: q.icon,
      target: q.target,
      reward: q.reward,
      progress,
      pct: Math.min(100, Math.round((raw / q.target) * 100)),
      complete: raw >= q.target,
    };
  });
}

export function questsSummary(qs: QuestState[]): {
  completed: number;
  total: number;
  reward: number;
} {
  return {
    completed: qs.filter((q) => q.complete).length,
    total: qs.length,
    reward: qs.filter((q) => q.complete).reduce((s, q) => s + q.reward, 0),
  };
}
