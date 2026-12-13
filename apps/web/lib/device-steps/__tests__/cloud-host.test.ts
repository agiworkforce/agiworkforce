import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('@/lib/e2b/agent-home', async (importOriginal) => ({
  ...(await importOriginal<AgentHomeModule>()),
  agentHomeAvailable: () => true,
}));
vi.mock('@/lib/server/data-region', async (importOriginal) => ({
  ...(await importOriginal<DataRegionModule>()),
  managedCloudDataRegion: () => 'us',
}));

const evaluateFlagsForSubject = vi.hoisted(() => vi.fn());
vi.mock('@/lib/feature-flags/flag-evaluation-service', async (importOriginal) => ({
  ...(await importOriginal<FlagEvaluationServiceModule>()),
  evaluateFlagsForSubject,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { cloudHostStepToolDefs, resolveCloudHostForTurn } from '../cloud-host';
import { CLOUD_HOST_STEP_TOOLS } from '../cloud-host-steps';

type LoggerModule = typeof import('@/lib/logger');
type AgentHomeModule = typeof import('@/lib/e2b/agent-home');
type DataRegionModule = typeof import('@/lib/server/data-region');
type FlagEvaluationServiceModule = typeof import('@/lib/feature-flags/flag-evaluation-service');

const CONVERSATION = '00000000-0000-4000-8000-0000000000aa';

function dbReturning(
  rows: Array<{ agent_id: string; environment: string; status: string; computer_rules?: unknown }>,
) {
  const query = vi.fn(async () => rows);
  return { db: { query } as unknown as DatabaseAdapter, query };
}

function overrideOn() {
  evaluateFlagsForSubject.mockResolvedValue({
    'computer.agent_home': {
      key: 'computer.agent_home',
      variant: 'on',
      enabled: true,
      reason: 'user_override',
      ruleId: null,
      version: 1,
    },
  });
}

describe('the cloud host for a turn', () => {
  it('is declared on the thread of an active computer agent, for an admitted account', async () => {
    overrideOn();
    const { db, query } = dbReturning([
      {
        agent_id: 'agent-1',
        environment: 'computer',
        status: 'active',
        computer_rules: { purchase: 'never' },
      },
    ]);
    const host = await resolveCloudHostForTurn({
      db,
      userId: 'user-1',
      conversationId: CONVERSATION,
      planTier: 'max',
    });
    expect(host).toEqual({
      userId: 'user-1',
      agentId: 'agent-1',
      conversationId: CONVERSATION,
      planTier: 'max',
      rules: { purchase: 'never' },
    });
    expect(query).toHaveBeenCalledWith(expect.stringContaining('c.user_id = $2'), [
      CONVERSATION,
      'user-1',
    ]);
  });

  it("is not declared when the person's rules for the computer cannot be read", async () => {
    overrideOn();
    const { db } = dbReturning([
      {
        agent_id: 'agent-1',
        environment: 'computer',
        status: 'active',
        computer_rules: { purchase: 'sometimes' },
      },
    ]);
    expect(
      await resolveCloudHostForTurn({
        db,
        userId: 'user-1',
        conversationId: CONVERSATION,
        planTier: 'max',
      }),
    ).toBeNull();
  });

  it('is not declared on a cloud agent thread, a plain chat, or a paused agent', async () => {
    overrideOn();
    for (const rows of [
      [{ agent_id: 'agent-1', environment: 'cloud', status: 'active' }],
      [],
      [{ agent_id: 'agent-1', environment: 'computer', status: 'paused' }],
    ]) {
      const { db } = dbReturning(rows);
      expect(
        await resolveCloudHostForTurn({
          db,
          userId: 'user-1',
          conversationId: CONVERSATION,
          planTier: 'max',
        }),
      ).toBeNull();
    }
  });

  it('never reaches a BYOK, Local or Free route, even with the override on', async () => {
    overrideOn();
    for (const plan of ['byok', 'local-only', 'free', 'premium']) {
      const { db, query } = dbReturning([
        { agent_id: 'agent-1', environment: 'computer', status: 'active' },
      ]);
      expect(
        await resolveCloudHostForTurn({
          db,
          userId: 'user-1',
          conversationId: CONVERSATION,
          planTier: plan,
        }),
        plan,
      ).toBeNull();
      expect(query, plan).not.toHaveBeenCalled();
    }
  });

  it('is not declared without the per-user override, or when the flag store fails', async () => {
    const { db } = dbReturning([
      { agent_id: 'agent-1', environment: 'computer', status: 'active' },
    ]);
    evaluateFlagsForSubject.mockResolvedValue({});
    expect(
      await resolveCloudHostForTurn({
        db,
        userId: 'u',
        conversationId: CONVERSATION,
        planTier: 'max',
      }),
    ).toBeNull();
    evaluateFlagsForSubject.mockRejectedValue(new Error('store down'));
    expect(
      await resolveCloudHostForTurn({
        db,
        userId: 'u',
        conversationId: CONVERSATION,
        planTier: 'max',
      }),
    ).toBeNull();
  });

  it('does not query for a missing or malformed conversation id', async () => {
    const { db, query } = dbReturning([]);
    expect(
      await resolveCloudHostForTurn({ db, userId: 'u', conversationId: 'temp-1', planTier: 'max' }),
    ).toBeNull();
    expect(
      await resolveCloudHostForTurn({
        db,
        userId: 'u',
        conversationId: undefined,
        planTier: 'max',
      }),
    ).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it('offers exactly the cloud computer steps, described as the cloud computer', () => {
    const defs = cloudHostStepToolDefs({
      userId: 'u',
      agentId: 'a',
      conversationId: CONVERSATION,
      planTier: 'max',
      rules: {},
    });
    expect(defs.map((def) => def.function.name).sort()).toEqual([...CLOUD_HOST_STEP_TOOLS].sort());
    for (const def of defs) {
      expect(def.function.description).toContain("agent's own cloud computer");
      expect(def.function.description).not.toContain("user's own machine");
    }
  });
});
