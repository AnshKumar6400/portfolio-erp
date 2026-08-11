import { type ContributionStats, computeBadges, computeLevel, computeXp } from '@/lib/levels';
import { describe, expect, it } from 'vitest';

const base: ContributionStats = {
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
};

describe('computeXp', () => {
  it('weights each contribution and sorts the breakdown by points', () => {
    const { total, breakdown } = computeXp({
      ...base,
      timeEntries: 10, // 50
      tasksCompleted: 3, // 30
      invoicesCreated: 2, // 24
    });
    expect(total).toBe(104);
    expect(breakdown[0]?.key).toBe('timeEntry');
    expect(breakdown.every((l) => l.count > 0)).toBe(true);
  });

  it('omits zero-count lines', () => {
    const { breakdown } = computeXp({ ...base, projectUpdates: 1 });
    expect(breakdown).toHaveLength(1);
    expect(breakdown[0]?.key).toBe('projectUpdate');
  });

  it('folds in kudos and stored bonus points', () => {
    const { total, breakdown } = computeXp({ ...base, kudosReceived: 2, bonusPoints: 100 });
    expect(total).toBe(2 * 15 + 100);
    expect(breakdown.find((l) => l.key === 'bonus')?.points).toBe(100);
    expect(breakdown.find((l) => l.key === 'kudosReceived')?.count).toBe(2);
  });
});

describe('computeLevel', () => {
  it('starts at level 1 with no XP', () => {
    const l = computeLevel(0);
    expect(l.level).toBe(1);
    expect(l.name).toBe('Contributor');
    expect(l.toNext).toBe(250);
    expect(l.pct).toBe(0);
  });

  it('progresses within a level', () => {
    const l = computeLevel(500); // L2 (250) → L3 (750)
    expect(l.level).toBe(2);
    expect(l.intoLevel).toBe(250);
    expect(l.span).toBe(500);
    expect(l.pct).toBe(50);
    expect(l.toNext).toBe(250);
  });

  it('caps at the top level', () => {
    const l = computeLevel(12_000);
    expect(l.level).toBe(7);
    expect(l.isMax).toBe(true);
    expect(l.toNext).toBeNull();
    expect(l.pct).toBe(100);
  });

  it('never goes below level 1 for negative/zero', () => {
    expect(computeLevel(-50).level).toBe(1);
  });
});

describe('computeBadges', () => {
  it('marks earned vs locked with progress', () => {
    const badges = computeBadges({
      ...base,
      activeDays: 3,
      tasksCompleted: 10,
      timeEntries: 5,
      longestStreak: 7,
      transparencyScore: 95,
    });
    const byKey = Object.fromEntries(badges.map((b) => [b.key, b]));
    expect(byKey.first_steps?.earned).toBe(true);
    expect(byKey.closer?.earned).toBe(true);
    expect(byKey.on_fire?.earned).toBe(true);
    expect(byKey.crystal_clear?.earned).toBe(true);
    // locked with partial progress
    expect(byKey.timekeeper?.earned).toBe(false);
    expect(byKey.timekeeper?.pct).toBe(25); // 5/20
    expect(byKey.unstoppable?.earned).toBe(false);
  });

  it('handles a brand-new user (everything locked except nothing)', () => {
    const badges = computeBadges(base);
    expect(badges.every((b) => !b.earned)).toBe(true);
    expect(badges.find((b) => b.key === 'crystal_clear')?.pct).toBe(0);
  });
});
