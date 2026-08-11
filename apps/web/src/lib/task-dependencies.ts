/** A directed edge means `taskId` is blocked by `dependsOnTaskId`. */
export type TaskDependencyEdge = { taskId: string; dependsOnTaskId: string };

/**
 * True when adding `taskId -> dependsOnTaskId` would make the dependency graph
 * cyclic. Starting at the proposed blocker, walk its existing blockers; if we
 * can reach the task being edited, the new edge closes a cycle.
 */
export function wouldCreateTaskDependencyCycle(
  taskId: string,
  dependsOnTaskId: string,
  edges: readonly TaskDependencyEdge[],
): boolean {
  const blockersByTask = new Map<string, string[]>();
  for (const edge of edges) {
    const blockers = blockersByTask.get(edge.taskId) ?? [];
    blockers.push(edge.dependsOnTaskId);
    blockersByTask.set(edge.taskId, blockers);
  }

  const pending = [dependsOnTaskId];
  const visited = new Set<string>();
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current || visited.has(current)) continue;
    if (current === taskId) return true;
    visited.add(current);
    pending.push(...(blockersByTask.get(current) ?? []));
  }
  return false;
}
