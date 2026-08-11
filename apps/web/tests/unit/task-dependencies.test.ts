import { wouldCreateTaskDependencyCycle } from '@/lib/task-dependencies';
import { describe, expect, it } from 'vitest';

describe('wouldCreateTaskDependencyCycle', () => {
  it('allows an acyclic dependency', () => {
    expect(
      wouldCreateTaskDependencyCycle('task-a', 'task-b', [
        { taskId: 'task-b', dependsOnTaskId: 'task-c' },
      ]),
    ).toBe(false);
  });

  it('rejects cycles of more than two tasks', () => {
    expect(
      wouldCreateTaskDependencyCycle('task-a', 'task-b', [
        { taskId: 'task-b', dependsOnTaskId: 'task-c' },
        { taskId: 'task-c', dependsOnTaskId: 'task-a' },
      ]),
    ).toBe(true);
  });

  it('terminates on an existing graph cycle unrelated to the proposed edge', () => {
    expect(
      wouldCreateTaskDependencyCycle('task-a', 'task-b', [
        { taskId: 'task-b', dependsOnTaskId: 'task-c' },
        { taskId: 'task-c', dependsOnTaskId: 'task-b' },
      ]),
    ).toBe(false);
  });
});
