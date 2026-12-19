import { describe, expect, it } from 'vitest';
import { mcpBackgroundTaskProgressId } from '@agiworkforce/cloud-contracts';

import type { AgentActivityEntry } from '../agentActivity';
import { backgroundTaskActivityRows, isBackgroundTaskActivityEntry } from '../backgroundTasks';

const TASK = '0190a000-0000-4000-8000-000000000001';

function progress(progressId: string, summary = 'step'): AgentActivityEntry {
  return {
    kind: 'progress',
    id: `progress:${progressId}`,
    progressId,
    summary,
    status: 'running',
    startedAtMs: 1,
  };
}

describe('background task activity rows', () => {
  it('finds the tasks a turn started, once each, from the shared progress id', () => {
    const entries = [
      progress('thinking'),
      progress(mcpBackgroundTaskProgressId(TASK), 'Fixture CRM is working on this'),
      progress(mcpBackgroundTaskProgressId(TASK), 'Fixture CRM finished'),
    ];
    expect(backgroundTaskActivityRows({ entries })).toEqual([
      { taskId: TASK, summary: 'Fixture CRM is working on this' },
    ]);
    expect(entries.map(isBackgroundTaskActivityEntry)).toEqual([false, true, true]);
  });

  it('ignores a row whose id is not a task id', () => {
    expect(isBackgroundTaskActivityEntry(progress('mcp-task:not-a-uuid'))).toBe(false);
    expect(backgroundTaskActivityRows(null)).toEqual([]);
  });
});
