import { beforeEach, describe, expect, it, vi } from 'vitest';
import { modelRegistry, providerKeepsInputsOutOfTraining } from '@agiworkforce/model-registry';
import { resolveAutoRoute } from '@agiworkforce/routing';
import { listCanonicalModels } from '@agiworkforce/types';
import {
  inMemoryPolicySource,
  type InMemoryPolicy,
} from '@/lib/server/managed-cloud-routing/__tests__/in-memory-policy-source';
type CloudCodeSessionServiceModule = typeof import('@/lib/services/cloud-code-session-service');
type LoggerModule = typeof import('@/lib/logger');

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/services/cloud-code-session-service', async (importOriginal) => ({
  ...(await importOriginal<CloudCodeSessionServiceModule>()),
  getCloudCodeSession: mocks.getSession,
}));

import { CloudCodeValidationError } from '@/lib/services/cloud-code-session-service';
import {
  CloudCodeModelMayTrainError,
  prepareCloudCodeAgentTurn,
} from '@/lib/services/cloud-code-agent-service';

const ROUTE_PROVIDERS: ReadonlySet<string> = new Set(
  Object.values(modelRegistry.routes).map((route) => route.provider),
);
const PLAN = 'max';

/** A model a Code turn on this plan is admitted on, and the provider it runs through. */
function codeModel(keepsOutOfTraining: boolean): string {
  const model = listCanonicalModels().find((candidate) => {
    const ownRouteId = Object.entries(modelRegistry.routes).find(
      ([, route]) =>
        route.modelKey === candidate.id &&
        (route.provider === candidate.provider ||
          (candidate.provider === 'open_router' && route.provider === 'open_router')),
    )?.[0];
    if (!ownRouteId) return false;
    const decision = resolveAutoRoute({
      selection: candidate.id,
      taskType: 'coding',
      trustMode: 'managed_cloud',
      subscriptionTier: PLAN,
      runtimeProfileId: 'web/cloud-chat',
      requiredRouteId: ownRouteId,
    });
    return (
      decision.status === 'selected' &&
      providerKeepsInputsOutOfTraining(candidate.provider) === keepsOutOfTraining &&
      providerKeepsInputsOutOfTraining(decision.provider) === keepsOutOfTraining
    );
  });
  if (!model)
    throw new Error(`No Code model with keepsOutOfTraining=${String(keepsOutOfTraining)}`);
  return model.id;
}

const KEEPS_OUT = codeModel(true);
const MAY_TRAIN = codeModel(false);
const OWNER = { userId: 'user-1', organizationId: null };
const SESSION_ID = '11111111-1111-4111-8111-111111111111';

function dbFor(optedOut: boolean | Error) {
  return {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('from public.user_settings')) {
        if (optedOut instanceof Error) throw optedOut;
        return [{ opted_out: optedOut }];
      }
      if (sql.includes('insert into cloud_code_agent_turns')) return [{ id: 'turn-1' }];
      return [];
    }),
  };
}

function prepare(
  db: ReturnType<typeof dbFor>,
  model: string,
  policy: Partial<InMemoryPolicy> = {},
) {
  return prepareCloudCodeAgentTurn(
    {
      db: db as never,
      owner: OWNER,
      sessionId: SESSION_ID,
      goal: 'fix the failing test',
      model,
      planTier: PLAN,
      idempotencyKey: 'key-1',
      signal: new AbortController().signal,
    },
    inMemoryPolicySource({
      availableProviderIds: ROUTE_PROVIDERS,
      deploymentRegion: 'us',
      ...policy,
    }),
  );
}

function openedTurn(db: ReturnType<typeof dbFor>): boolean {
  return db.query.mock.calls.some(([sql]) => sql.includes('cloud_code_agent_turns'));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ state: 'ready', archivedAt: null, runtimeId: null });
});

describe('AGI Code turns honour the provider-training opt-out', () => {
  it('opens a turn on a model that may train when the account has not opted out', async () => {
    const db = dbFor(false);

    await expect(prepare(db, MAY_TRAIN)).resolves.toMatchObject({ turnId: 'turn-1' });
  });

  it('refuses a model that may train for an account that opted out, before opening a turn', async () => {
    const db = dbFor(true);

    await expect(prepare(db, MAY_TRAIN)).rejects.toBeInstanceOf(CloudCodeModelMayTrainError);
    expect(openedTurn(db)).toBe(false);
  });

  it('refuses through admission when the account rules carry the opt-out', async () => {
    const db = dbFor(false);

    await expect(prepare(db, MAY_TRAIN, { trainingOptOut: true })).rejects.toBeInstanceOf(
      CloudCodeModelMayTrainError,
    );
    expect(openedTurn(db)).toBe(false);
  });

  it('refuses when the setting cannot be read', async () => {
    const db = dbFor(new Error('settings unavailable'));

    await expect(prepare(db, MAY_TRAIN)).rejects.toBeInstanceOf(CloudCodeModelMayTrainError);
  });

  it('runs a model that keeps inputs out of training without reading the setting', async () => {
    const db = dbFor(true);

    await expect(prepare(db, KEEPS_OUT)).resolves.toMatchObject({ turnId: 'turn-1' });
    expect(db.query.mock.calls.some(([sql]) => sql.includes('user_settings'))).toBe(false);
  });
});

describe('AGI Code turns go through managed admission (W7)', () => {
  it.each([
    ['the model is switched off', { switchedOff: { modelKeys: [MAY_TRAIN] } }],
    [
      'every operator that serves it is switched off',
      { switchedOff: { providers: [...ROUTE_PROVIDERS] } },
    ],
    [
      'the workspace blocks it',
      {
        workspaceModelPolicy: {
          allowedProviders: [],
          blockedProviders: [],
          allowedModels: [],
          blockedModels: [MAY_TRAIN],
        },
      },
    ],
  ])('refuses the turn when %s, before opening it', async (_, policy) => {
    const db = dbFor(false);

    await expect(
      prepareCloudCodeAgentTurn(
        {
          db: db as never,
          owner: { userId: 'user-1', organizationId: 'org-1' },
          sessionId: SESSION_ID,
          goal: 'fix the failing test',
          model: MAY_TRAIN,
          planTier: PLAN,
          idempotencyKey: 'key-1',
          signal: new AbortController().signal,
        },
        inMemoryPolicySource({
          availableProviderIds: ROUTE_PROVIDERS,
          deploymentRegion: 'us',
          ...policy,
        }),
      ),
    ).rejects.toBeInstanceOf(CloudCodeValidationError);
    expect(openedTurn(db)).toBe(false);
  });
});

describe("an AGI Code turn runs on its model's own route", () => {
  // A model served directly and through the Vercel gateway: with zero data
  // retention required, admission would otherwise move the turn onto the
  // gateway while the agent loop still speaks the model's own API.
  const DIRECT_AND_GATEWAY = listCanonicalModels().find((candidate) => {
    const providers = Object.values(modelRegistry.routes)
      .filter((route) => route.modelKey === candidate.id && route.selectable)
      .map((route) => route.provider);
    return (
      providers.includes(candidate.provider) &&
      providers.includes('vercel_gateway') &&
      Object.values(modelRegistry.routes).some(
        (route) =>
          route.modelKey === candidate.id &&
          route.provider === candidate.provider &&
          route.dataRetention === 'provider_default',
      )
    );
  });

  it('refuses rather than moving the turn onto a gateway', async () => {
    expect(DIRECT_AND_GATEWAY, 'fixture model served directly and by the gateway').toBeDefined();
    const db = dbFor(false);

    await expect(
      prepare(db, DIRECT_AND_GATEWAY!.id, { zeroDataRetentionRequired: true }),
    ).rejects.toBeInstanceOf(CloudCodeValidationError);
    expect(openedTurn(db)).toBe(false);
  });

  it("dispatches the model's own provider when its route is admitted", async () => {
    const db = dbFor(false);

    await expect(prepare(db, DIRECT_AND_GATEWAY!.id)).resolves.toMatchObject({
      provider: DIRECT_AND_GATEWAY!.provider,
    });
  });
});
