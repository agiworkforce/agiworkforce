import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TERMINAL_AGENT_TASK_STATES } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import { listCloudAgentRuns } from '../cloud-agent-run-service';

function makeDb() {
  const issued: { sql: string; params: unknown[] }[] = [];
  const db = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      issued.push({ sql, params });
      return [];
    }),
    execute: vi.fn(),
    transaction: vi.fn(),
    withUser: vi.fn(),
    withOrg: vi.fn(),
    dispose: vi.fn(),
  };
  return { db: db as never, issued };
}

beforeEach(() => {
  vi.clearAllMocks();
});

/**
 * Work writes a run for the planning turn and another when the plan starts, so
 * a task list built from runs showed every Work chat twice (web Tasks and the
 * Chrome Tasks sheet). The rule lives in SQL so pagination stays correct.
 */
describe('listCloudAgentRuns one row per conversation', () => {
  it('leaves out a finished run once a later run in the listed modes exists for its chat', async () => {
    const { db, issued } = makeDb();

    await listCloudAgentRuns(db, {
      userId: 'user-1',
      states: ['ready_for_review'],
      workModes: ['agiwork'],
    });

    const sql = issued[0]?.sql ?? '';
    expect(sql).toContain('from public.cloud_agent_runs later_run');
    expect(sql).toContain('later_run.conversation_id = runs.conversation_id');
    expect(sql).toContain('later_run.work_mode = any($7::text[])');
    expect(sql).toContain('(later_run.created_at, later_run.id) > (runs.created_at, runs.id)');
    // Only a finished run gives way; an active one stays so it can be stopped.
    expect(sql).toContain('runs.state <> all($9::text[])');
    expect(new Set(issued[0]?.params[8] as string[])).toEqual(new Set(TERMINAL_AGENT_TASK_STATES));
  });

  it('never collapses a request id lookup or an unfiltered listing', async () => {
    const { db, issued } = makeDb();

    await listCloudAgentRuns(db, {
      userId: 'user-1',
      states: ['ready_for_review'],
      requestId: 'agi.chat.web.send.0f3b2a1c-0000-4000-8000-000000000000',
    });

    const sql = issued[0]?.sql ?? '';
    expect(sql).toContain('$3::text is not null');
    expect(sql).toContain('$7::text[] is null');
    expect(issued[0]?.params[6]).toBeNull();
  });

  it('keeps the search pattern bound after the finished states', async () => {
    const { db, issued } = makeDb();

    await listCloudAgentRuns(db, {
      userId: 'user-1',
      states: ['ready_for_review'],
      workModes: ['agiwork'],
      text: 'cubes',
    });

    expect(issued[0]?.sql).toContain('conversations.title ilike $10');
    expect(issued[0]?.params[9]).toBe('%cubes%');
  });
});
