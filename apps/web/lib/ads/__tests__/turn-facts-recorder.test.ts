import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: vi.fn() }));

import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';

import {
  recordAdTurnFacts,
  scheduleAdTurnFacts,
  type AdTurnFactsInput,
} from '../turn-facts-recorder';
import { ANSWER_ID, CONVERSATION_ID, USER_ID, fakeDb } from './fakes';

const SUBJECT = { userId: USER_ID } as FlagSubject;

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
    const db = fakeDb([[/insert into public\.ad_turn_facts/, []]]);
    const databaseFor = vi.fn(() => db);
    const workspace = '66666666-6666-4666-8666-666666666666';

    await recordAdTurnFacts(
      { ...INPUT, organizationId: workspace },
      { servingOn: async () => true, databaseFor },
    );

    expect(databaseFor).toHaveBeenCalledWith({ userId: USER_ID, organizationId: workspace });
    expect(db.calls).toHaveLength(1);
    const call = db.calls[0]!;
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
    const columns =
      /\(([^)]+)\)\s+values/
        .exec(call.sql)?.[1]
        ?.split(',')
        .map((name) => name.trim()) ?? [];
    expect(columns).toHaveLength(call.params.length);
    const byColumn = Object.fromEntries(columns.map((name, index) => [name, call.params[index]]));
    expect(byColumn).toMatchObject({
      temporary_chat: false,
      tool_used: false,
      memory_in_context: true,
      work_mode: null,
      sensitive_context: null,
      zero_data_retention_only: null,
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

describe('scheduleAdTurnFacts', () => {
  it('does not throw when there is no request scope to defer into', async () => {
    const { after } = await import('next/server');
    vi.mocked(after).mockImplementation(() => {
      throw new Error('outside a request scope');
    });

    expect(() => scheduleAdTurnFacts({ ...INPUT, surface: 'chrome' })).not.toThrow();
  });

  it('defers the write with after() and returns at once', async () => {
    const { after } = await import('next/server');
    vi.mocked(after).mockImplementation(() => undefined);

    scheduleAdTurnFacts(INPUT);

    expect(after).toHaveBeenCalledTimes(1);
  });
});
