import { stageRouteHandoff, takeRouteHandoff } from '@/src/navigation/routeHandoff';

interface CloudCodeGoalTarget {
  accountKey: string;
  sessionId: string;
}

function goalSlot({ accountKey, sessionId }: CloudCodeGoalTarget) {
  return `cloud-code-goal:${encodeURIComponent(accountKey)}/${encodeURIComponent(sessionId)}` as const;
}

export function stageCloudCodeGoal(target: CloudCodeGoalTarget & { goal: string }): void {
  const goal = target.goal.trim();
  if (!target.accountKey || !target.sessionId || !goal) return;
  stageRouteHandoff(goalSlot(target), goal);
}

export function takeCloudCodeGoal(target: CloudCodeGoalTarget): string | null {
  if (!target.accountKey || !target.sessionId) return null;
  return takeRouteHandoff(goalSlot(target));
}
