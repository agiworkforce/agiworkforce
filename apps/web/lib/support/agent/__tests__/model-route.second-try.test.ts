import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MODEL_FAMILY_REGISTRY, resolveModelFamilySlot } from '@agiworkforce/types';
import { inMemoryPolicySource } from '@/lib/server/managed-cloud-routing/__tests__/in-memory-policy-source';

type LoggerModule = typeof import('@/lib/logger');
type AdapterModule = typeof import('@/lib/services/provider-adapter-service');
type LedgerModule = typeof import('@/lib/services/cogs-ledger-service');
type SettingsModule = typeof import('@/lib/server/settings-registry');

/**
 * The second try against the real router and the real admission rules: the same model on its
 * other admitted route after the provider fails, never another model, never past the setting,
 * the deadline or the daily ceiling, and every call costed to its conversation.
 */
const mocks = vi.hoisted(() => ({
  policy: { current: null as unknown },
  setting: vi.fn(async (_key: string) => 'route_and_model' as unknown),
  adapter: vi.fn(),
  cost: vi.fn(async (_event: Record<string, unknown>) => {}),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/managed-cloud-routing/policy-source', () => ({
  productionPolicySource: new Proxy(
    {},
    { get: (_target, key) => (mocks.policy.current as Record<PropertyKey, unknown>)[key] },
  ),
}));
vi.mock('@/lib/server/settings-registry', async (importOriginal) => ({
  ...(await importOriginal<SettingsModule>()),
  readSetting: mocks.setting,
}));
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<AdapterModule>()),
  buildServerProviderAdapter: mocks.adapter,
}));
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<LedgerModule>()),
  recordSettledProviderCost: mocks.cost,
}));

import {
  callSupportModel,
  SUPPORT_TURN_MODEL_FAMILY,
  SUPPORT_TURN_STRONGER_FAMILY,
  type SupportModelCallInput,
} from '../answer/model-route';

const FAMILY = SUPPORT_TURN_MODEL_FAMILY!;
const DIRECT = MODEL_FAMILY_REGISTRY[FAMILY].provider;
const GATEWAY = 'open_router';
const CONVERSATION = '00000000-0000-4000-8000-000000000000';

function call(overrides: Partial<SupportModelCallInput> = {}) {
  return callSupportModel({
    userMessage: 'My reply is stuck',
    promptId: 'support.turn',
    family: FAMILY,
    maxOutputTokens: 1000,
    personal: true,
    userId: null,
    conversationId: CONVERSATION,
    surface: 'app',
    admitModelCall: async () => true,
    ...overrides,
  });
}

type Chunk = Record<string, unknown>;

/** Each dispatch provider answers with its own chunks; an Error in the list breaks the stream. */
function providers(byProvider: Record<string, (Chunk | Error)[]>): string[] {
  const dispatched: string[] = [];
  mocks.adapter.mockImplementation((provider: string) => ({
    stream: () =>
      (async function* () {
        dispatched.push(provider);
        for (const chunk of byProvider[provider] ?? [new Error(`no such provider ${provider}`)]) {
          if (chunk instanceof Error) throw chunk;
          yield chunk;
        }
      })(),
  }));
  return dispatched;
}

const REPLY: Chunk[] = [
  { type: 'text-delta', delta: '{"kind":"abstain"}' },
  { type: 'usage', inputTokens: 100, outputTokens: 20 },
];

beforeEach(() => {
  vi.clearAllMocks();
  process.env['SUPPORT_AGENT_ENABLED'] = '1';
  mocks.setting.mockResolvedValue('route_and_model');
  mocks.policy.current = inMemoryPolicySource({
    availableProviderIds: new Set([DIRECT, GATEWAY, 'openrouter']),
  });
});

describe('when the provider fails', () => {
  it('tries the same model once on its other admitted route', async () => {
    const dispatched = providers({
      [DIRECT]: [new Error('529 overloaded')],
      openrouter: REPLY,
    });
    const result = await call();
    expect(result.status).toBe('ok');
    expect(dispatched).toEqual([DIRECT, 'openrouter']);
    expect(result.route?.modelKey).toBe(resolveModelFamilySlot(FAMILY));
    expect(mocks.cost).toHaveBeenCalledTimes(1);
  });

  it('gives up after the second and reports the failure', async () => {
    const dispatched = providers({
      [DIRECT]: [new Error('529')],
      openrouter: [new Error('502')],
    });
    await expect(call()).resolves.toMatchObject({
      status: 'unavailable',
      reason: 'provider_error',
    });
    expect(dispatched).toHaveLength(2);
  });

  it('stays on one route when the founder turned the second try off', async () => {
    mocks.setting.mockResolvedValue('off');
    const dispatched = providers({ [DIRECT]: [new Error('529')], openrouter: REPLY });
    await expect(call()).resolves.toMatchObject({ status: 'unavailable' });
    expect(dispatched).toEqual([DIRECT]);
  });

  it('never uses a route the operator switched off', async () => {
    mocks.policy.current = inMemoryPolicySource({
      availableProviderIds: new Set([DIRECT, GATEWAY, 'openrouter']),
      switchedOff: { providers: [GATEWAY] },
    });
    const dispatched = providers({ [DIRECT]: [new Error('529')], openrouter: REPLY });
    await expect(call()).resolves.toMatchObject({ status: 'unavailable' });
    expect(dispatched).toEqual([DIRECT]);
  });

  it('starts no second call it has no time to finish, or that the daily ceiling refuses', async () => {
    const dispatched = providers({ [DIRECT]: [new Error('529')], openrouter: REPLY });
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const slow = vi.fn(async () => {
      now += 45_000;
      return true;
    });
    await call({ deadlineAt: now + 50_000, admitModelCall: slow });
    expect(dispatched).toEqual([DIRECT]);
    vi.restoreAllMocks();

    const admit = vi
      .fn(async () => true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    await call({ admitModelCall: admit });
    expect(admit).toHaveBeenCalledTimes(2);
    expect(dispatched).toEqual([DIRECT, DIRECT]);
  });
});

describe('what a call costs', () => {
  it('is recorded for its conversation, and for one that broke off after it was billed', async () => {
    providers({
      [DIRECT]: [{ type: 'usage', inputTokens: 100, outputTokens: 7 }, new Error('reset')],
      openrouter: REPLY,
    });
    await call();
    const rows = mocks.cost.mock.calls.map(([event]) => event);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      taskOutcome: 'undelivered',
      sessionId: CONVERSATION,
      customerCanonicalMicrousd: 0,
      usage: { promptTokens: 100, completionTokens: 7, operation: 'support_turn' },
    });
    expect(rows[1]).toMatchObject({ taskOutcome: 'delivered', sessionId: CONVERSATION });
    expect(rows[0]?.['sourceRef']).not.toBe(rows[1]?.['sourceRef']);
  });

  it('never throws away a sound answer because its cost could not be written', async () => {
    providers({ [DIRECT]: REPLY });
    mocks.cost.mockRejectedValueOnce(new Error('ledger down'));
    await expect(call()).resolves.toMatchObject({ status: 'ok' });
  });
});

describe('the stronger model', () => {
  it('is another tier of the same provider, admitted by the same rules', async () => {
    const stronger = SUPPORT_TURN_STRONGER_FAMILY!;
    expect(MODEL_FAMILY_REGISTRY[stronger].provider).toBe(DIRECT);
    expect(MODEL_FAMILY_REGISTRY[stronger].tier).toBe('balanced');
    expect(resolveModelFamilySlot(stronger)).not.toBe(resolveModelFamilySlot(FAMILY));
    providers({ [DIRECT]: REPLY });
    const result = await call({ family: stronger });
    expect(result).toMatchObject({
      status: 'ok',
      route: { provider: DIRECT, modelKey: resolveModelFamilySlot(stronger) },
    });
  });
});
