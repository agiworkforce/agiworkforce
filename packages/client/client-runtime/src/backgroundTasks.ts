import {
  isTerminalMcpBackgroundTaskStatus,
  parseMcpBackgroundTaskProgressId,
} from '@agiworkforce/cloud-contracts';

import type { AgentActivityEntry, AgentActivityState } from './agentActivity';

// A connector call that became an MCP background task appears in its turn's
// activity as a progress row whose id names the task. That row's own status
// only says what the turn saw; the task's real state comes from the hosted
// status list, so every surface shows these rows apart from the turn's steps.

export interface BackgroundTaskActivityRow {
  taskId: string;
  summary: string;
}

/** The task a row stands for, or null for an ordinary step. */
export function backgroundTaskIdOfEntry(entry: AgentActivityEntry): string | null {
  return entry.kind === 'progress' ? parseMcpBackgroundTaskProgressId(entry.progressId) : null;
}

export function isBackgroundTaskActivityEntry(entry: AgentActivityEntry): boolean {
  return backgroundTaskIdOfEntry(entry) !== null;
}

/** The background tasks a turn started, in the order it started them. */
export function backgroundTaskActivityRows(
  activity: Pick<AgentActivityState, 'entries'> | null | undefined,
): BackgroundTaskActivityRow[] {
  const rows: BackgroundTaskActivityRow[] = [];
  const seen = new Set<string>();
  for (const entry of activity?.entries ?? []) {
    const taskId = backgroundTaskIdOfEntry(entry);
    if (!taskId || seen.has(taskId) || entry.kind !== 'progress') continue;
    seen.add(taskId);
    rows.push({ taskId, summary: entry.summary });
  }
  return rows;
}

export { isTerminalMcpBackgroundTaskStatus };
