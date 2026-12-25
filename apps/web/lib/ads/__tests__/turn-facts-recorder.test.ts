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
const onSwitches = async () => ({ serving: true, providerHouse: true });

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
    served_provider: 'provider-a',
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
  servedProvider: 'provider-a',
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

    await recordAdTurnFacts(INPUT, {
      switches: async () => ({ serving: false, providerHouse: true }),
      databaseFor,
    });

    expect(databaseFor).not.toHaveBeenCalled();
  });

  it('writes nothing for a surface the code does not allow, not even a switch read', async () => {
    const switches = vi.fn(onSwitches);
    const databaseFor = vi.fn();

    await recordAdTurnFacts({ ...INPUT, surface: 'chrome' }, { switches, databaseFor });

    expect(switches).not.toHaveBeenCalled();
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
      { switches: onSwitches, databaseFor },
    );

    expect(databaseFor).toHaveBeenCalledWith({ userId: USER_ID, organizationId: workspace });
    expect(db.calls).toHaveLength(2);
    expect(db.calls[0]!.params).toEqual([ANSWER_ID, USER_ID, CONVERSATION_ID]);
    const call = db.calls[1]!;
    expect(call.sql).toContain('on conflict (message_id) do nothing');
    expect(call.params.slice(0, 8)).toEqual([
      ANSWER_ID,
      USER_ID,
      CONVERSATION_ID,
      'web',
      'free',
      'general',
      null,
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
        switches: onSwitches,
        databaseFor: () => {
          throw new Error('db down');
        },
      }),
    ).resolves.toBeUndefined();
    await expect(
      recordAdTurnFacts(INPUT, {
        switches: async () => {
          throw new Error('flags down');
        },
        databaseFor: vi.fn(),
      }),
    ).resolves.toBeUndefined();
  });
});

describe('recordAdTurnFacts: nothing is written for a person who cannot get an ad', () => {
  async function recorded(input: AdTurnFactsInput, switches = onSwitches) {
    const db = fakeDb([
      [/delete from public\.ad_turn_facts/, []],
      [/insert into public\.ad_turn_facts/, [{ message_id: ANSWER_ID }]],
    ]);
    const databaseFor = vi.fn(() => db);
    await recordAdTurnFacts(input, { switches, databaseFor });
    return { db, databaseFor };
  }

  it('records a turn when every known fact leaves an ad possible', async () => {
    const { db } = await recorded({ ...INPUT, globalPrivacyControl: false });

    expect(db.calls.some((call) => /insert into public\.ad_turn_facts/.test(call.sql))).toBe(true);
  });

  it('writes nothing, and reads no switch, when the opt-out signal is on', async () => {
    const switches = vi.fn(onSwitches);

    const { databaseFor } = await recorded({ ...INPUT, globalPrivacyControl: true }, switches);

    expect(databaseFor).not.toHaveBeenCalled();
    expect(switches).not.toHaveBeenCalled();
  });

  it('writes nothing when the house provider’s switch is off', async () => {
    const { databaseFor } = await recorded(INPUT, async () => ({
      serving: true,
      providerHouse: false,
    }));

    expect(databaseFor).not.toHaveBeenCalled();
  });

  it.each(['premium', 'ultra', 'max_5x'])(
    'writes nothing for a person on the %s plan',
    async (planTier) => {
      const { databaseFor } = await recorded({ ...INPUT, planTier });

      expect(databaseFor).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['an opt-out signal that is not known', { globalPrivacyControl: undefined }],
    ['an opt-out signal that is null', { globalPrivacyControl: null }],
    ['a plan that is not known', { planTier: null }],
    ['a provider that served the answer that is not known', { servedProvider: undefined }],
  ])('still records a turn with %s', async (_label, change) => {
    const { db } = await recorded({ ...INPUT, ...change });

    expect(db.calls.some((call) => /insert into public\.ad_turn_facts/.test(call.sql))).toBe(true);
  });

  it('records a control-arm person too: the holdout row both arms share needs their facts', async () => {
    // The recorder reads no arm at all, so the holdout's exposure count stays whole.
    const { db } = await recorded(INPUT);

    expect(db.calls.some((call) => /insert into public\.ad_turn_facts/.test(call.sql))).toBe(true);
  });
});

describe('recordAdTurnFacts: a Continue under a condition that skips recording', () => {
  const conditions: Array<[string, Partial<AdTurnFactsInput>, typeof onSwitches]> = [
    ['an opt-out signal', { globalPrivacyControl: true }, onSwitches],
    ['a plan that is not a candidate', { planTier: 'premium' }, onSwitches],
    [
      'a house provider that is switched off',
      {},
      async () => ({ serving: true, providerHouse: false }),
    ],
  ];

  it.each(conditions)(
    'takes the first save’s row out and writes nothing for %s',
    async (_label, change, switches) => {
      const db = fakeDb([[/delete from public\.ad_turn_facts/, []]]);

      await recordAdTurnFacts(
        { ...CLEAN_INPUT, ...change, continuationLeg: true } as AdTurnFactsInput,
        { switches, databaseFor: () => db },
      );

      expect(db.calls).toHaveLength(1);
      expect(db.calls[0]!.sql).toMatch(/^delete from public\.ad_turn_facts/);
      expect(db.calls[0]!.sql).not.toMatch(/returning/);
      expect(db.calls[0]!.params).toEqual([ANSWER_ID, USER_ID, CONVERSATION_ID]);
    },
  );

  it.each(conditions)(
    'still writes nothing at all for the same condition when it is not a Continue (%s)',
    async (_label, change, switches) => {
      const databaseFor = vi.fn();

      await recordAdTurnFacts(
        { ...CLEAN_INPUT, ...change, continuationLeg: false } as AdTurnFactsInput,
        { switches, databaseFor },
      );

      expect(databaseFor).not.toHaveBeenCalled();
    },
  );

  it('opens no handle for a Continue while the master switch is off', async () => {
    const databaseFor = vi.fn();

    await recordAdTurnFacts(
      { ...CLEAN_INPUT, globalPrivacyControl: true, continuationLeg: true },
      { switches: async () => ({ serving: false, providerHouse: true }), databaseFor },
    );

    expect(databaseFor).not.toHaveBeenCalled();
  });

  it('records a Continue as usual when nothing excludes the person', async () => {
    const db = fakeDb([
      [/delete from public\.ad_turn_facts/, []],
      [/insert into public\.ad_turn_facts/, [{ message_id: ANSWER_ID }]],
    ]);

    await recordAdTurnFacts(
      { ...CLEAN_INPUT, continuationLeg: true },
      { switches: onSwitches, databaseFor: () => db },
    );

    expect(db.calls.some((call) => /insert into public\.ad_turn_facts/.test(call.sql))).toBe(true);
  });
});

describe('recordAdTurnFacts: any later save of an existing message id merges', () => {
  it.each([undefined, false, true])(
    'never replaces a row with a cleaner one, whatever continuationLeg says (%s)',
    async (continuationLeg) => {
      const db = fakeDb([
        [
          /delete from public\.ad_turn_facts\s+where message_id = \$1 and user_id = \$2 and conversation_id = \$3\s+returning/,
          [
            cleanEarlierRow({
              tool_used: true,
              served_provider: 'provider-a',
              memory_in_context: null,
            }),
          ],
        ],
        [/insert into public\.ad_turn_facts/, [{ message_id: ANSWER_ID }]],
      ]);

      await recordAdTurnFacts(
        {
          ...CLEAN_INPUT,
          servedProvider: 'provider-b',
          ...(continuationLeg === undefined ? {} : { continuationLeg }),
        },
        { switches: onSwitches, databaseFor: () => db },
      );

      expect(insertedRow(db.calls.find((call) => /insert into/.test(call.sql))!)).toMatchObject({
        tool_used: true,
        memory_in_context: null,
        served_provider: null,
        sources_cited: false,
      });
    },
  );

  it('does not read continuationLeg to choose how to merge', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const source = readFileSync(join(__dirname, '..', 'turn-facts-recorder.ts'), 'utf8');

    expect(source.match(/continuationLeg/g)?.length).toBeLessThanOrEqual(4);
    expect(source).not.toMatch(/continuation\s*\?[^:]*mergeAdTurnFacts/);
  });
});

describe('recordAdTurnFacts: the provider that served the answer', () => {
  it('stores the provider key, and null for a missing or malformed one', async () => {
    for (const [servedProvider, stored] of [
      ['provider-a', 'provider-a'],
      [undefined, null],
      [null, null],
      ['Provider A', null],
      ['', null],
      ['x'.repeat(70), null],
    ] as const) {
      const db = fakeDb([
        [/delete from public\.ad_turn_facts/, []],
        [/insert into public\.ad_turn_facts/, [{ message_id: ANSWER_ID }]],
      ]);
      await recordAdTurnFacts(
        { ...INPUT, ...(servedProvider === undefined ? {} : { servedProvider }) },
        { switches: onSwitches, databaseFor: () => db },
      );
      expect(insertedRow(db.calls.find((call) => /insert into/.test(call.sql))!)).toMatchObject({
        served_provider: stored,
      });
    }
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
    await recordAdTurnFacts(later, { switches: onSwitches, databaseFor: () => db });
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
    // Only Free is an ads plan, so the other plan is one an earlier version recorded.
    const row = await continueOver([cleanEarlierRow({ plan_tier: 'basic' })], {
      ...CLEAN_INPUT,
      taskType: 'coding',
    });

    expect(row).toMatchObject({ plan_tier: null, task_type: null });
  });

  it('a Continue served by another provider, or by none known, makes the provider unknown', async () => {
    for (const servedProvider of ['provider-b', undefined]) {
      const row = await continueOver([cleanEarlierRow()], {
        ...CLEAN_INPUT,
        servedProvider,
      } as AdTurnFactsInput);

      expect(row['served_provider']).toBeNull();
    }
  });

  it('a Continue served by the same provider keeps it', async () => {
    const row = await continueOver([cleanEarlierRow()], CLEAN_INPUT);

    expect(row['served_provider']).toBe('provider-a');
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

    await recordAdTurnFacts(CLEAN_INPUT, { switches: onSwitches, databaseFor: () => db });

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
