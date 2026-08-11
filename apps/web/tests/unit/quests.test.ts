import { type QuestContext, computeQuests, questsSummary } from '@/lib/quests';
import { describe, expect, it } from 'vitest';

const ctx = (over: Partial<QuestContext> = {}): QuestContext => ({
  daysLoggedThisWeek: 0,
  tasksCompletedThisWeek: 0,
  staleTasks: 0,
  openTasks: 0,
  projectUpdatesThisWeek: 0,
  kudosGivenThisWeek: 0,
  ...over,
});

describe('computeQuests', () => {
  it('computes progress and completion', () => {
    const qs = computeQuests(ctx({ daysLoggedThisWeek: 4, tasksCompletedThisWeek: 1 }));
    const time = qs.find((q) => q.key === 'time_tracker');
    expect(time?.complete).toBe(true);
    expect(time?.pct).toBe(100);
    const closer = qs.find((q) => q.key === 'closer');
    expect(closer?.complete).toBe(false);
    expect(closer?.progress).toBe(1);
  });

  it('hides the fresh-board quest when there are no open tasks', () => {
    const qs = computeQuests(ctx({ openTasks: 0 }));
    expect(qs.find((q) => q.key === 'fresh_board')).toBeUndefined();
  });

  it('marks fresh-board complete only when open tasks exist and none are stale', () => {
    expect(
      computeQuests(ctx({ openTasks: 3, staleTasks: 0 })).find((q) => q.key === 'fresh_board')
        ?.complete,
    ).toBe(true);
    expect(
      computeQuests(ctx({ openTasks: 3, staleTasks: 1 })).find((q) => q.key === 'fresh_board')
        ?.complete,
    ).toBe(false);
  });

  it('summarises completed quests and their reward', () => {
    const qs = computeQuests(ctx({ daysLoggedThisWeek: 5, kudosGivenThisWeek: 1 }));
    const sum = questsSummary(qs);
    expect(sum.completed).toBe(2);
    expect(sum.reward).toBe(40 + 20);
  });
});
