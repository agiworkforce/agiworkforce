// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('./agent-notification-service', async (importOriginal) => ({
  ...(await importOriginal<AgentNotificationServiceModule>()),
  notifyAgentRunEvent: vi.fn(async () => ({ pushed: false })),
  trackAgentRunOutcome: vi.fn(),
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  createCloudAgentRun,
  listCloudAgentRuns,
  listCloudAgentRunsForAgent,
  readAgentPresence,
  readAgentPresences,
} from './cloud-agent-run-service';

type AgentNotificationServiceModule = typeof import('./agent-notification-service');

const USER = 'user-1';
const AGENT = '0190a000-0000-7000-8000-0000000000a1';
const OTHER_AGENT = '0190a000-0000-7000-8000-0000000000a2';
const THIRD_AGENT = '0190a000-0000-7000-8000-0000000000a3';
const ORGANIZATION = '0190a000-0000-7000-8000-0000000000f1';

const RUN_ROW = {
  id: '0190a000-0000-7000-8000-000000000001',
  user_id: USER,
  request_id: 'agi.chat.web.send.turn-1',
  conversation_id: '0190a000-0000-7000-8000-000000000099',
  agent_id: AGENT,
  origin_surface: 'web',
  work_mode: 'chat',
  state: 'running',
  provider: 'anthropic',
  model: 'claude-test',
  last_event_sequence: 2,
  cancellation_requested_at: null,
  completed_at: null,
  created_at: '2026-07-17T20:00:00.000Z',
  updated_at: '2026-07-17T20:00:01.000Z',
};

const query = vi.fn();
const db = { query } as unknown as DatabaseAdapter;

beforeEach(() => {
  query.mockReset();
});

describe('a run bound to an agent', () => {
  const input = {
    userId: USER,
    requestId: 'agi.chat.web.send.turn-1',
    conversationId: RUN_ROW.conversation_id,
    originSurface: 'web' as const,
    workMode: 'chat' as const,
    provider: 'anthropic',
    model: 'claude-test',
  };

  it('stores the agent it was started for, and only an agent the person can see', async () => {
    query.mockResolvedValueOnce([RUN_ROW]);

    const run = await createCloudAgentRun(db, { ...input, agentId: AGENT });

    expect(run.agentId).toBe(AGENT);
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/insert into public\.cloud_agent_runs\s*\([^)]*\bagent_id\b/i);
    expect(sql).toMatch(/select id from public\.user_agents where id = \$8::uuid/i);
    expect(params.at(-1)).toBe(AGENT);
  });

  it('stores no agent when none is given', async () => {
    query.mockResolvedValueOnce([{ ...RUN_ROW, agent_id: null }]);

    const run = await createCloudAgentRun(db, input);

    expect(run.agentId).toBeNull();
    expect((query.mock.calls[0] as [string, unknown[]])[1].at(-1)).toBeNull();
  });

  it('refuses an agent id that is not a uuid before it reaches the database', async () => {
    await expect(createCloudAgentRun(db, { ...input, agentId: 'not-an-agent' })).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });

  it('leaves agentId off a row read without the column, and reports a null one as null', async () => {
    const { agent_id: _agentId, ...withoutColumn } = RUN_ROW;
    query
      .mockResolvedValueOnce([withoutColumn])
      .mockResolvedValueOnce([{ ...RUN_ROW, agent_id: null }]);

    const unknown = await createCloudAgentRun(db, input);
    const agentless = await createCloudAgentRun(db, input);

    expect(unknown).not.toHaveProperty('agentId');
    expect(agentless.agentId).toBeNull();
  });

  // The stored row is the source of truth. A replay of the same request with a
  // different agent must read back the original binding, and nothing in this
  // service writes agent_id after insert.
  it('has no statement that rewrites agent_id after the run exists', async () => {
    const { readFile } = await import('node:fs/promises');
    const source = await readFile(new URL('./cloud-agent-run-service.ts', import.meta.url), 'utf8');
    const updates = source.match(/update public\.cloud_agent_runs[\s\S]*?(?=where|returning)/gi);
    expect(updates?.length).toBeGreaterThan(0);
    for (const update of updates ?? []) expect(update).not.toMatch(/\bagent_id\b/);
  });
});

describe('listing the runs of one agent', () => {
  beforeEach(() => {
    query.mockResolvedValue([]);
  });

  it('filters by the agent inside the caller own runs', async () => {
    await listCloudAgentRuns(db, { userId: USER, states: ['running'], agentId: AGENT });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/runs\.user_id = \$1/);
    expect(sql).toMatch(/runs\.agent_id = \$10::uuid/);
    expect(params[9]).toBe(AGENT);
  });

  it('numbers the agent after the text filter when both are given', async () => {
    await listCloudAgentRuns(db, {
      userId: USER,
      states: ['running'],
      agentId: AGENT,
      text: 'invoice',
    });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("conversations.title ilike $10 escape '\\'");
    expect(sql).toMatch(/runs\.agent_id = \$11::uuid/);
    expect(params[10]).toBe(AGENT);
  });

  it('names an agent run by the prompt that started it, not the first one of the thread', async () => {
    await listCloudAgentRunsForAgent(db, { userId: USER, agentId: AGENT });

    const [sql] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(
      /coalesce\(run_prompt\.preview, first_prompt\.preview\) as conversation_preview/,
    );
    expect(sql).toMatch(/where message\.conversation_id = runs\.conversation_id/);
    expect(sql).toMatch(/message\.created_at <= runs\.created_at \+ interval '1 second'/);
    expect(sql).toMatch(
      /order by message\.created_at desc, message\.id desc\s+limit 1\s+\) run_prompt on true/,
    );
  });

  it('adds no agent parameter when no agent is asked for', async () => {
    await listCloudAgentRuns(db, { userId: USER, states: ['running'] });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toContain('runs.agent_id');
    expect(sql).not.toContain('run_prompt.');
    expect(params).toHaveLength(9);
  });

  it('refuses an agent id that is not a uuid before it reaches the database', async () => {
    await expect(
      listCloudAgentRuns(db, { userId: USER, states: ['running'], agentId: "x' or true" }),
    ).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });

  it('lists every state of the agent by default, in every work mode', async () => {
    await listCloudAgentRunsForAgent(db, { userId: USER, agentId: AGENT });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/runs\.agent_id = \$10::uuid/);
    expect(params[1]).toEqual(expect.arrayContaining(['running', 'completed', 'cancelled']));
    expect(params[6]).toBeNull();
    expect(params[9]).toBe(AGENT);
  });

  it('pages with the same cursor the task list uses', async () => {
    const newer = { ...RUN_ROW, id: '0190a000-0000-7000-8000-000000000002' };
    query.mockResolvedValueOnce([RUN_ROW, newer]);

    const page = await listCloudAgentRunsForAgent(db, { userId: USER, agentId: AGENT, limit: 1 });

    expect(page.runs.map((run) => run.agentId)).toEqual([AGENT]);
    expect(page.next).toEqual({ updatedAt: RUN_ROW.updated_at, id: RUN_ROW.id });
  });
});

describe('an agent presence read from its runs', () => {
  type Rows = { cloud: { agent_id: string; state: string }[]; schedule: unknown[] };

  function runsAre({ cloud, schedule }: Rows) {
    query.mockImplementation(async (sql: string) =>
      sql.includes('scheduled_task_runs') ? schedule : cloud,
    );
  }

  it('is Working while a cloud run of the agent is running', async () => {
    runsAre({ cloud: [{ agent_id: AGENT, state: 'running' }], schedule: [] });

    expect(await readAgentPresence(db, USER, ORGANIZATION, { id: AGENT, status: 'active' })).toBe(
      'working',
    );
  });

  it('is Idle once the agent has no active run', async () => {
    runsAre({ cloud: [], schedule: [] });

    expect(await readAgentPresence(db, USER, ORGANIZATION, { id: AGENT, status: 'active' })).toBe(
      'idle',
    );
  });

  it('is Needs input when a schedule run of the agent awaits approval', async () => {
    runsAre({
      cloud: [{ agent_id: AGENT, state: 'running' }],
      schedule: [{ agent_id: AGENT, status: 'awaiting_approval' }],
    });

    expect(await readAgentPresence(db, USER, ORGANIZATION, { id: AGENT, status: 'active' })).toBe(
      'needs_input',
    );
  });

  it('is Working while a schedule run of the agent runs', async () => {
    runsAre({ cloud: [], schedule: [{ agent_id: AGENT, status: 'running' }] });

    expect(await readAgentPresence(db, USER, ORGANIZATION, { id: AGENT, status: 'active' })).toBe(
      'working',
    );
  });

  it('is Paused when the agent is paused, whatever its runs are doing', async () => {
    runsAre({ cloud: [{ agent_id: AGENT, state: 'running' }], schedule: [] });

    expect(await readAgentPresence(db, USER, ORGANIZATION, { id: AGENT, status: 'paused' })).toBe(
      'paused',
    );
  });

  it('reads many agents in two queries, each from its own runs only', async () => {
    runsAre({
      cloud: [
        { agent_id: AGENT, state: 'ready_for_review' },
        { agent_id: AGENT, state: 'queued' },
        { agent_id: OTHER_AGENT, state: 'awaiting_input' },
      ],
      schedule: [],
    });

    const presences = await readAgentPresences(db, USER, ORGANIZATION, [
      { id: AGENT, status: 'active' },
      { id: OTHER_AGENT, status: 'active' },
      { id: THIRD_AGENT, status: 'active' },
    ]);

    expect(Object.fromEntries(presences)).toEqual({
      [AGENT]: 'working',
      [OTHER_AGENT]: 'needs_input',
      [THIRD_AGENT]: 'idle',
    });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('asks only for the caller runs of the agents named, and only runs still in progress', async () => {
    runsAre({ cloud: [], schedule: [] });

    await readAgentPresences(db, USER, ORGANIZATION, [{ id: AGENT, status: 'active' }]);

    const cloud = query.mock.calls.find(([sql]) => !String(sql).includes('scheduled_task_runs'));
    const schedule = query.mock.calls.find(([sql]) => String(sql).includes('scheduled_task_runs'));
    expect(cloud?.[0]).toMatch(/where user_id = \$1\s+and agent_id = any\(\$2::uuid\[\]\)/i);
    expect(cloud?.[0]).toMatch(/organization_id is not distinct from \$4::uuid/);
    expect(cloud?.[1]).toEqual([
      USER,
      [AGENT],
      expect.arrayContaining(['running', 'awaiting_input', 'ready_for_review']),
      ORGANIZATION,
      'chat',
    ]);
    expect((cloud?.[1] as unknown[])[2]).not.toContain('completed');
    expect((cloud?.[1] as unknown[])[2]).not.toContain('paused');
    expect(schedule?.[0]).toMatch(/tasks\.user_id = \$1/);
    expect(schedule?.[0]).toMatch(/tasks\.agent_id = any\(\$2::uuid\[\]\)/);
    expect(schedule?.[0]).toMatch(/tasks\.organization_id is not distinct from \$3::uuid/);
    expect(schedule?.[1]).toEqual([USER, [AGENT], ORGANIZATION]);
  });

  // Every reply in the thread is a chat run that ends in ready_for_review. The
  // person watched it, so it is not a deliverable waiting for them.
  it('holds no agent for review on a finished reply the person watched', async () => {
    runsAre({ cloud: [], schedule: [] });

    await readAgentPresences(db, USER, ORGANIZATION, [{ id: AGENT, status: 'active' }]);

    const cloud = query.mock.calls.find(([sql]) => !String(sql).includes('scheduled_task_runs'));
    expect(cloud?.[0]).toMatch(/state <> 'ready_for_review' or work_mode <> \$5/);
    expect((cloud?.[1] as unknown[])[4]).toBe('chat');
  });

  it('reads nothing for no agents', async () => {
    expect(await readAgentPresences(db, USER, ORGANIZATION, [])).toEqual(new Map());
    expect(query).not.toHaveBeenCalled();
  });
});
