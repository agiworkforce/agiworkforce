import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('next/server', () => ({ after: vi.fn() }));
type NeonDbModule = typeof import('@/lib/server/neon-db');
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(),
}));

import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';

import {
  recordAdTurnFacts,
  scheduleAdTurnFacts,
  type AdTurnFactsInput,
} from '../turn-facts-recorder';
import { ANSWER_ID, CONVERSATION_ID, USER_ID, fakeDb } from './fakes';

const SUBJECT = { userId: USER_ID } as FlagSubject;

function insertedRow(call: { sql: string; params: unknown[] }): Record<string, unknown> {
  const columns =
    /\(([^)]+)\)\s+values/
      .exec(call.sql)?.[1]
      ?.split(',')
      .map((name) => name.trim()) ?? [];
  expect(columns).toHaveLength(call.params.length);
  return Object.fromEntries(columns.map((name, index) => [name, call.params[index]]));
}

/** A clean row as an earlier save of the same answer left it. */
function cleanEarlierRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...Object.fromEntries(
      [
        'workspace_turn',
        'temporary_chat',
        'work_mode',
        'agent_turn',
        'cloud_host',
        'research_mode',
        'cloud_run',
        'tool_used',
        'sources_cited',
        'google_user_data',
        'untrusted_context',
        'attachments_present',
        'large_file_turn',
        'project_sources_present',
        'health_space',
        'memory_in_context',
        'memory_cited',
        'past_chats_cited',
        'sensitive_context',
        'zero_data_retention_only',
        'no_training_only',
      ].map((column) => [column, false]),
    ),
    plan_tier: 'free',
    task_type: 'general',
    created_at: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

const CLEAN_INPUT: AdTurnFactsInput = {
  ...Object.fromEntries(
    [
      'temporaryChat',
      'workMode',
      'agentTurn',
      'cloudHost',
      'researchMode',
      'cloudRun',
      'toolUsed',
      'sourcesCited',
      'googleUserData',
      'untrustedContext',
      'attachmentsPresent',
      'largeFileTurn',
      'projectSourcesPresent',
      'healthSpace',
      'memoryInContext',
      'memoryCited',
      'pastChatsCited',
      'sensitiveContext',
      'zeroDataRetentionOnly',
      'noTrainingOnly',
    ].map((key) => [key, false]),
  ),
  messageId: ANSWER_ID,
  conversationId: CONVERSATION_ID,
  userId: USER_ID,
  organizationId: null,
  surface: 'web',
  planTier: 'free',
  taskType: 'general',
  flagSubject: { userId: USER_ID } as FlagSubject,
};

const INPUT: AdTurnFactsInput = {
  messageId: ANSWER_ID,
  conversationId: CONVERSATION_ID,
  userId: USER_ID,
  organizationId: null,
  surface: 'web',
  planTier: 'free',
  taskType: 'general',
  flagSubject: SUBJECT,
  temporaryChat: false,
  toolUsed: false,
  memoryInContext: true,
};

beforeEach(() => vi.clearAllMocks());

describe('recordAdTurnFacts', () => {
  it('returns before opening a database handle when the master switch reads off', async () => {
    const databaseFor = vi.fn();

    await recordAdTurnFacts(INPUT, { servingOn: async () => false, databaseFor });

    expect(databaseFor).not.toHaveBeenCalled();
  });

  it('writes nothing for a surface the code does not allow, not even a switch read', async () => {
    const servingOn = vi.fn(async () => true);
    const databaseFor = vi.fn();

    await recordAdTurnFacts({ ...INPUT, surface: 'chrome' }, { servingOn, databaseFor });

    expect(servingOn).not.toHaveBeenCalled();
    expect(databaseFor).not.toHaveBeenCalled();
  });

  it('writes one row under the claimed user scope, with unrecorded facts as null and a workspace as a flag only', async () => {
    const db = fakeDb([
      [/delete from public\.ad_turn_facts/, []],
      [/insert into public\.ad_turn_facts/, [{ message_id: ANSWER_ID }]],
    ]);
    const databaseFor = vi.fn(() => db);
    const workspace = '66666666-6666-4666-8666-666666666666';

    await recordAdTurnFacts(
      { ...INPUT, organizationId: workspace },
      { servingOn: async () => true, databaseFor },
    );

    expect(databaseFor).toHaveBeenCalledWith({ userId: USER_ID, organizationId: workspace });
    expect(db.calls).toHaveLength(2);
    expect(db.calls[0]!.params).toEqual([ANSWER_ID, USER_ID, CONVERSATION_ID]);
    const call = db.calls[1]!;
    expect(call.sql).toContain('on conflict (message_id) do nothing');
    expect(call.params.slice(0, 7)).toEqual([
      ANSWER_ID,
      USER_ID,
      CONVERSATION_ID,
      'web',
      'free',
      'general',
      true,
    ]);
    const byColumn = insertedRow(call);
    expect(byColumn).toMatchObject({
      temporary_chat: false,
      tool_used: false,
      memory_in_context: true,
      work_mode: null,
      sensitive_context: null,
      zero_data_retention_only: null,
      created_at: null,
    });
    expect(call.params).not.toContain(workspace);
  });

  it('never throws: a failed write is logged and leaves the turn ineligible', async () => {
    await expect(
      recordAdTurnFacts(INPUT, {
        servingOn: async () => true,
        databaseFor: () => {
          throw new Error('db down');
        },
      }),
    ).resolves.toBeUndefined();
    await expect(
      recordAdTurnFacts(INPUT, {
        servingOn: async () => {
          throw new Error('flags down');
        },
        databaseFor: vi.fn(),
      }),
    ).resolves.toBeUndefined();
  });
});

describe('a later save of the same answer (Continue) can only make it less eligible', () => {
  async function continueOver(
    earlier: Record<string, unknown>[],
    later: AdTurnFactsInput,
  ): Promise<Record<string, unknown>> {
    const db = fakeDb([
      [/delete from public\.ad_turn_facts/, earlier],
      [/insert into public\.ad_turn_facts/, [{ message_id: ANSWER_ID }]],
    ]);
    await recordAdTurnFacts(later, { servingOn: async () => true, databaseFor: () => db });
    return insertedRow(db.calls.find((call) => /insert into/.test(call.sql))!);
  }

  it('a clean row, then a Continue that used a tool, leaves the answer ineligible', async () => {
    const row = await continueOver([cleanEarlierRow()], { ...CLEAN_INPUT, toolUsed: true });

    expect(row).toMatchObject({ tool_used: true, sources_cited: false });
  });

  it('a clean row, then a Continue with a fact it could not establish, leaves it unknown', async () => {
    const row = await continueOver([cleanEarlierRow()], {
      ...CLEAN_INPUT,
      memoryInContext: undefined,
    });

    expect(row['memory_in_context']).toBeNull();
  });

  it('a row that used a tool stays so after a clean Continue, and keeps its first time', async () => {
    const row = await continueOver(
      [cleanEarlierRow({ tool_used: true, cloud_host: null })],
      CLEAN_INPUT,
    );

    expect(row).toMatchObject({
      tool_used: true,
      cloud_host: null,
      created_at: '2026-12-01T10:00:00.000Z',
    });
  });

  it('a Continue on another plan or task type makes either unknown', async () => {
    const row = await continueOver([cleanEarlierRow()], {
      ...CLEAN_INPUT,
      planTier: 'pro',
      taskType: 'coding',
    });

    expect(row).toMatchObject({ plan_tier: null, task_type: null });
  });

  it('two clean saves stay clean', async () => {
    const row = await continueOver([cleanEarlierRow()], CLEAN_INPUT);

    expect(row).toMatchObject({ tool_used: false, memory_in_context: false, plan_tier: 'free' });
  });

  it('merges whatever a concurrent save wrote in between, and drops the row if it cannot settle', async () => {
    let inserts = 0;
    const db = fakeDb([
      [
        /delete from public\.ad_turn_facts\s+where message_id = \$1 and user_id = \$2 and conversation_id = \$3\s+returning/,
        [cleanEarlierRow({ agent_turn: true })],
      ],
      [
        /insert into public\.ad_turn_facts/,
        () => {
          inserts += 1;
          return [];
        },
      ],
      [/delete from public\.ad_turn_facts/, []],
    ]);

    await recordAdTurnFacts(CLEAN_INPUT, { servingOn: async () => true, databaseFor: () => db });

    expect(inserts).toBe(3);
    expect(
      insertedRow(db.calls.filter((call) => /insert into/.test(call.sql)).at(-1)!),
    ).toMatchObject({
      agent_turn: true,
    });
    expect(db.calls.at(-1)!.sql).not.toMatch(/returning/);
  });
});

describe('scheduleAdTurnFacts', () => {
  it('does not throw when there is no request scope to defer into', async () => {
    const { after } = await import('next/server');
    vi.mocked(after).mockImplementation(() => {
      throw new Error('outside a request scope');
    });

    expect(() => scheduleAdTurnFacts({ ...INPUT, surface: 'chrome' })).not.toThrow();
    const { logger } = await import('@/lib/logger');
    expect(logger.info).toHaveBeenCalledWith(
      { event: 'ads_turn_facts_detached', errorKind: 'Error' },
      expect.any(String),
    );
  });

  it('defers the write with after() and returns at once', async () => {
    const { after } = await import('next/server');
    vi.mocked(after).mockImplementation(() => undefined);

    scheduleAdTurnFacts(INPUT);

    expect(after).toHaveBeenCalledTimes(1);
  });
});
