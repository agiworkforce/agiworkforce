import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlanMaxConcurrentTurns } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  createCloudAgentRun: vi.fn(),
  findActiveCloudAgentRunForConversation: vi.fn(),
}));

vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<CloudAgentRunServiceModule>()),
  createCloudAgentRun: mocks.createCloudAgentRun,
  findActiveCloudAgentRunForConversation: mocks.findActiveCloudAgentRunForConversation,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  EXECUTOR_HELD_TASK_STATES,
  HUMAN_HELD_TASK_STATES,
} from '@/lib/services/cloud-agent-run-service';
import { CLOUD_AGENT_ORPHANED_RUN_AGE_SECONDS } from '@/lib/services/cloud-agent-run-reaper';
import {
  admitConversationTurn,
  admitResumedTurn,
  resumedTurnLimitResponse,
  userTurnsLockKey,
} from './conversation-turn-admission';

type CloudAgentRunServiceModule = typeof import('@/lib/services/cloud-agent-run-service');

const USER = 'user-1';
const CONVERSATION = '0190a000-0000-7000-8000-0000000000c1';
const PLAN = 'premium';
const CEILING = getPlanMaxConcurrentTurns(PLAN);

const input = {
  userId: USER,
  requestId: 'agi.chat.web.send.turn-2',
  originSurface: 'web' as const,
  workMode: 'chat' as const,
  provider: 'anthropic',
  model: 'claude-test',
  planTier: PLAN,
};

function database(liveRuns: number) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) => {
    if (sql.includes('from public.cloud_agent_runs runs')) return [{ active: liveRuns }];
    if (sql.includes('web_conversations')) return [{ agent_id: null }];
    return [];
  });
  const db = {
    query,
    transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({ query })),
  };
  return { db: db as unknown as DatabaseAdapter, query };
}

function countCall(query: ReturnType<typeof database>['query']): [string, unknown[]] {
  const call = query.mock.calls.find(([sql]) =>
    String(sql).includes('from public.cloud_agent_runs runs'),
  );
  if (!call) throw new Error('the live runs were never counted');
  return call as [string, unknown[]];
}

describe("the plan's concurrent-turn ceiling at run admission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findActiveCloudAgentRunForConversation.mockResolvedValue(null);
    mocks.createCloudAgentRun.mockResolvedValue({ id: 'run-new' });
  });

  it('prerequisite: the plan has a finite ceiling', () => {
    expect(CEILING).toEqual(expect.any(Number));
    expect(CEILING).toBeGreaterThan(0);
  });

  it('refuses when runs an executor still holds reach the plan ceiling', async () => {
    const { db } = database(CEILING ?? 0);

    const admission = await admitConversationTurn(db, { ...input, conversationId: CONVERSATION });

    expect(admission).toEqual({
      admitted: false,
      concurrentTurns: { limit: CEILING, active: CEILING },
    });
    expect(mocks.createCloudAgentRun).not.toHaveBeenCalled();
  });

  it('refuses a turn with no conversation the same way', async () => {
    const { db } = database(CEILING ?? 0);

    const admission = await admitConversationTurn(db, input);

    expect(admission).toMatchObject({ admitted: false, concurrentTurns: { limit: CEILING } });
    expect(mocks.createCloudAgentRun).not.toHaveBeenCalled();
  });

  it('admits below the ceiling', async () => {
    const { db } = database((CEILING ?? 1) - 1);

    const admission = await admitConversationTurn(db, input);

    expect(admission).toEqual({ admitted: true, run: { id: 'run-new' } });
  });

  it('ignores runs waiting on a person, runs left past the reaper age and this request', async () => {
    const { db, query } = database(0);

    await admitConversationTurn(db, input);

    const [sql, params] = countCall(query);
    expect(params).toEqual([
      USER,
      [...EXECUTOR_HELD_TASK_STATES],
      CLOUD_AGENT_ORPHANED_RUN_AGE_SECONDS,
      input.requestId,
    ]);
    for (const state of HUMAN_HELD_TASK_STATES) expect(params[1]).not.toContain(state);
    expect(sql).toMatch(/updated_at >= now\(\) - make_interval\(secs => \$3\)/);
    expect(sql).toMatch(/cancellation_requested_at is null/);
  });

  it('does not count Code session or Slack task runs as chat turns', async () => {
    const { db, query } = database(0);

    await admitConversationTurn(db, input);

    const [sql] = countCall(query);
    expect(sql).toMatch(/not exists \(\s*select 1 from public\.cloud_code_agent_turns/);
    expect(sql).toMatch(/not exists \(\s*select 1 from public\.slack_assistant_runs/);
  });

  it("takes the user's lock before counting, with or without a conversation", async () => {
    for (const conversationId of [undefined, CONVERSATION]) {
      const { db, query } = database(0);
      await admitConversationTurn(db, { ...input, ...(conversationId ? { conversationId } : {}) });

      const lockIndex = query.mock.calls.findIndex(
        ([sql, params]) =>
          String(sql).includes('pg_advisory_xact_lock') &&
          (params as unknown[] | undefined)?.[0] === userTurnsLockKey(USER),
      );
      const countIndex = query.mock.calls.findIndex(([sql]) =>
        String(sql).includes('from public.cloud_agent_runs runs'),
      );
      expect(lockIndex).toBeGreaterThanOrEqual(0);
      expect(lockIndex).toBeLessThan(countIndex);
    }
  });
});

describe("the plan's concurrent-turn ceiling when a paused run resumes (S-F80)", () => {
  const RESUMED_RUN = '0190a000-0000-7000-8000-0000000000a1';
  const resume = { userId: USER, runId: RESUMED_RUN, planTier: PLAN };

  it('refuses when the other runs an executor still holds reach the plan ceiling', async () => {
    const { db } = database(CEILING ?? 0);

    await expect(admitResumedTurn(db, resume)).resolves.toEqual({
      admitted: false,
      concurrentTurns: { limit: CEILING, active: CEILING },
    });
  });

  it('admits below the ceiling', async () => {
    const { db } = database((CEILING ?? 1) - 1);

    await expect(admitResumedTurn(db, resume)).resolves.toEqual({ admitted: true });
  });

  it('leaves out the resumed run itself, which its claim already put back to running', async () => {
    const { db, query } = database(0);

    await admitResumedTurn(db, resume);

    const [sql, params] = countCall(query);
    expect(params).toEqual([
      USER,
      [...EXECUTOR_HELD_TASK_STATES],
      CLOUD_AGENT_ORPHANED_RUN_AGE_SECONDS,
      RESUMED_RUN,
    ]);
    expect(sql).toMatch(/runs\.id <> \$4::uuid/);
    expect(sql).not.toMatch(/request_id <> \$4/);
    expect(sql).toMatch(/not exists \(\s*select 1 from public\.slack_assistant_runs/);
  });

  it("takes the user's lock before counting", async () => {
    const { db, query } = database(0);

    await admitResumedTurn(db, resume);

    const lockIndex = query.mock.calls.findIndex(
      ([sql, params]) =>
        String(sql).includes('pg_advisory_xact_lock') &&
        (params as unknown[] | undefined)?.[0] === userTurnsLockKey(USER),
    );
    const countIndex = query.mock.calls.findIndex(([sql]) =>
      String(sql).includes('from public.cloud_agent_runs runs'),
    );
    expect(lockIndex).toBeGreaterThanOrEqual(0);
    expect(lockIndex).toBeLessThan(countIndex);
  });

  it('answers a refusal with the 429 a new turn over the ceiling gets', async () => {
    const { db } = database(CEILING ?? 0);

    const response = await resumedTurnLimitResponse(db, resume);

    expect(response?.status).toBe(429);
    await expect(response?.json()).resolves.toMatchObject({
      error: { code: 'concurrent_turn_limit_reached', concurrent_turn_limit: CEILING },
    });
    await expect(resumedTurnLimitResponse(database(0).db, resume)).resolves.toBeNull();
  });
});
