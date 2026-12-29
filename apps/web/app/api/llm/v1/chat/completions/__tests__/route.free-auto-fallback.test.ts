import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { modelRegistry } from '@agiworkforce/model-registry';
import { MAX_OVERLOAD_RETRIES } from '@agiworkforce/provider-runtime';
import { FALLBACK_REASON_HEADER, getRoutingSlotModel } from '@agiworkforce/types';

/**
 * Free Auto when OpenAI cannot answer (D-2026-12-01-04, settled 2026-12-02). The
 * route, the processor, the resolver, hop admission and the hold's own arithmetic
 * are the real ones; only the provider wires, the account and the reservation row
 * are stood in for.
 */
type TermsModule = typeof import('@/lib/server/terms');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type LoggerModule = typeof import('@/lib/logger');
type CorsModule = typeof import('@/lib/cors');
type ApiAuthModule = typeof import('@/lib/api-auth');
type FreeTrialModule = typeof import('@/lib/services/free-trial-service');
type RuntimeStateModule = typeof import('@/lib/services/free-lane/runtime-state-service');
type SkillCatalogModule = typeof import('@/lib/services/skill-catalog-service');

vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  readAdultEligibilityState: vi.fn(async () => 'confirmed'),
}));
vi.mock('@/lib/rate-limit', () => ({
  clientIpRateLimitIdentifier: vi.fn(() => 'client-ip'),
  withRateLimit: vi.fn().mockResolvedValue(null),
  acquireManagedTurnSlot: vi.fn(async () => ({
    admitted: true,
    limit: null,
    active: 0,
    slot: { release: async () => {} },
  })),
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/services/skill-catalog-service', async (importOriginal) => ({
  ...(await importOriginal<SkillCatalogModule>()),
  loadSelectableSkillCatalog: async () => [],
}));
vi.mock('@/lib/server/terms', async (importOriginal) => ({
  ...(await importOriginal<TermsModule>()),
  readTermsStanding: async () => ({ kind: 'current' }),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const { createDatabaseAdapterFake } = await import('@/test/database-adapter-fake');
  return {
    ...(await importOriginal<NeonDbModule>()),
    getNeonDb: () => createDatabaseAdapterFake(),
  };
});
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  withCorsRoute: (handler: (...args: unknown[]) => unknown) => handler,
}));

const health = vi.hoisted(() => ({ down: new Set<string>() }));
vi.mock('@/lib/services/free-lane/runtime-state-service', async (importOriginal) => ({
  ...(await importOriginal<RuntimeStateModule>()),
  getRouteHealthSnapshot: async (routeIds: readonly string[], nowMs: number) =>
    Object.fromEntries(
      routeIds
        .filter((routeId) => health.down.has(routeId))
        .map((routeId) => [
          routeId,
          {
            available: false,
            halfOpen: false,
            consecutiveFailures: 5,
            sampleCount: 5,
            cooldownUntilMs: nowMs + 60_000,
          },
        ]),
    ),
}));

type Reply = { chunks: Record<string, unknown>[] };
const wire = vi.hoisted(() => ({
  calls: [] as { provider: string; model: string }[],
  replies: {} as Record<string, { chunks: Record<string, unknown>[] }[]>,
}));

function wiredAdapter(provider: string) {
  return () => ({
    id: provider,
    label: provider,
    auth: [],
    config: {},
    catalog: async () => [],
    async *stream(request: { model: string }) {
      wire.calls.push({ provider, model: request.model });
      for (const chunk of wire.replies[provider]?.shift()?.chunks ?? []) yield chunk;
    },
  });
}
vi.mock('@agiworkforce/providers-openai', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createOpenAIAdapter: vi.fn(wiredAdapter('openai')),
}));
vi.mock('@agiworkforce/providers-anthropic', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createAnthropicAdapter: vi.fn(wiredAdapter('anthropic')),
}));
vi.mock('@agiworkforce/providers-openrouter', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createOpenRouterAdapter: vi.fn(wiredAdapter('openrouter')),
}));

const account = vi.hoisted(() => ({
  getUser: vi.fn(),
  getSubscription: vi.fn(),
  query: vi.fn(),
  begin: vi.fn(),
  settle: vi.fn(),
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: (...args: unknown[]) => account.getUser(...args),
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: async () => ({
    organizationId: null,
    db: { query: account.query },
    userId: 'user-free',
  }),
  getVerifiedBearerUserScopedDb: async () => ({
    organizationId: null,
    db: { query: account.query },
    userId: 'user-free',
  }),
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: {
    getSubscription: (...args: unknown[]) => account.getSubscription(...args),
    allocateCreditsForPeriod: vi.fn(),
  },
}));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialModule>()),
  beginFreeTrialRequest: account.begin,
  settleFreeTrialRequest: account.settle,
}));

import { logger } from '@/lib/logger';
import { POST } from '@/app/api/llm/v1/chat/completions/route';

const FREE_MODEL = getRoutingSlotModel('free_workhorse');
const FALLBACK_MODEL = getRoutingSlotModel('fast_anthropic');

const failure = (code: string, message: string): Reply => ({
  chunks: [
    { type: 'error', code, message, retryable: true },
    { type: 'stop', reason: 'error' },
  ],
});
const outage = () => failure('503', 'upstream unavailable');
const persistentOutage = () => Array.from({ length: MAX_OVERLOAD_RETRIES }, outage);
const unfunded = () =>
  failure(
    'insufficient_quota',
    'You exceeded your current quota, please check your plan and billing details.',
  );
const answer = (): Reply => ({
  chunks: [
    { type: 'text-delta', delta: 'The fallback answered.' },
    { type: 'usage', inputTokens: 1_000, outputTokens: 200 },
    { type: 'stop', reason: 'end_turn' },
  ],
});

let turn = 0;
function send(model: string, body: Record<string, unknown> = {}) {
  turn += 1;
  return POST(
    new NextRequest('http://localhost/api/llm/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-token',
        'Content-Type': 'application/json',
        'Idempotency-Key': `free-auto-fallback-${turn}`,
        'x-agi-surface': 'web',
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'What is the capital of France?' }],
        stream: false,
        ...body,
      }),
    }),
  );
}

/** Providers an operator has paused for Free, as `free_usage_admission_preview` answers them. */
let paused: string[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('OPENAI_API_KEY', 'sk-openai-test');
  vi.stubEnv('ANTHROPIC_API_KEY', 'sk-ant-test');
  vi.stubEnv('OPENROUTER_API_KEY', '');
  wire.calls = [];
  wire.replies = {};
  paused = [];
  health.down = new Set();
  account.getUser.mockResolvedValue({
    userId: 'user-free',
    email: 'free@example.com',
    boundSurface: 'web',
  });
  account.getSubscription.mockResolvedValue({
    id: 'sub-free',
    user_id: 'user-free',
    plan_tier: 'free',
    status: 'active',
    current_period_start: new Date(),
    current_period_end: new Date(Date.now() + 86_400_000),
    stripe_subscription_id: null,
    stripe_price_id: null,
  });
  account.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
    sql.includes('free_usage_admission_preview')
      ? (params[1] as string[]).map((provider) =>
          paused.includes(provider)
            ? { decision: 'refuse', reason: 'provider_paused', reset_at: null }
            : { decision: 'admit', reason: null, reset_at: null },
        )
      : [],
  );
  account.begin.mockImplementation(
    async (input: { userId: string; requestId: string; estimatedMicrousd: number }) => ({
      ok: true,
      reservation: {
        kind: 'free_trial',
        userId: input.userId,
        requestId: input.requestId,
        reservedMicrousd: input.estimatedMicrousd,
      },
    }),
  );
  account.settle.mockResolvedValue(150);
});

describe('Free Auto when OpenAI cannot answer', () => {
  it.each([true, false])(
    'moves to the Anthropic everyday family after a 503 and a quota error, billed once (stream: %s)',
    async (stream) => {
      wire.replies = { openai: [outage(), unfunded()], anthropic: [answer()] };

      const response = await send('auto', { stream });
      const body = await response.text();

      expect(response.status, body).toBe(200);
      expect(body).toContain('The fallback answered.');
      expect(wire.calls.map((call) => call.model)).toEqual([
        ...wire.calls.slice(0, -1).map(() => FREE_MODEL),
        FALLBACK_MODEL,
      ]);
      expect(wire.calls.at(-1)?.provider).toBe('anthropic');

      expect(account.begin).toHaveBeenCalledTimes(1);
      expect(account.settle).toHaveBeenCalledTimes(1);
      const settled = account.settle.mock.calls[0]![0];
      expect(settled).toMatchObject({
        outcome: 'completed',
        provider: 'anthropic',
        model: FALLBACK_MODEL,
      });
      // One hold, never raised, and the spend is inside it.
      const held = account.begin.mock.calls[0]![0].estimatedMicrousd;
      expect(settled.reservation.reservedMicrousd).toBe(held);
      expect(settled.cost.tokenMicrousd).toBeGreaterThan(0);
      expect(settled.cost.tokenMicrousd).toBeLessThanOrEqual(held);
      // The person is told which model answered, as after a paid failover.
      expect(body).toContain(FALLBACK_MODEL);
      if (stream) {
        expect(response.headers.get('X-AGI-Resolved-Model')).toBe(FALLBACK_MODEL);
        expect(response.headers.get(FALLBACK_REASON_HEADER)).toBe('managed_failover');
      }
    },
  );

  it('goes straight to that family, and says so, while OpenAI is known to be down', async () => {
    health.down = new Set(
      Object.entries(modelRegistry.routes)
        .filter(([, route]) => route.modelKey === FREE_MODEL)
        .map(([routeId]) => routeId),
    );
    wire.replies = { anthropic: [answer()] };

    const response = await send('auto', { stream: true });
    const body = await response.text();

    expect(body).toContain('The fallback answered.');
    expect(wire.calls).toEqual([{ provider: 'anthropic', model: FALLBACK_MODEL }]);
    expect(account.begin.mock.calls[0]![0]).toMatchObject({
      provider: 'anthropic',
      model: FALLBACK_MODEL,
      surface: 'web',
    });
    expect(account.settle).toHaveBeenCalledTimes(1);
    expect(response.headers.get('X-AGI-Resolved-Model')).toBe(FALLBACK_MODEL);
    expect(response.headers.get(FALLBACK_REASON_HEADER)).toBe('managed_failover');
  });

  it('tries the same model on its other route first when the OpenAI balance is empty', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', 'sk-or-test');
    wire.replies = {
      openai: [unfunded()],
      openrouter: [failure('402', 'Insufficient credits')],
      anthropic: [answer()],
    };

    const response = await send('auto');

    expect(response.status).toBe(200);
    expect(wire.calls.map((call) => call.provider)).toEqual(['openai', 'openrouter', 'anthropic']);
    expect(wire.calls.at(-1)?.model).toBe(FALLBACK_MODEL);
    expect(account.settle).toHaveBeenCalledTimes(1);
  });

  it.each(['speed', 'cost', 'quality'])(
    'stays on the plan model, with nothing to disclose, for the %s profile while OpenAI is healthy',
    async (routing_profile) => {
      wire.replies = { openai: [answer()], anthropic: [answer()] };

      const response = await send('auto', { stream: true, routing_profile });
      await response.text();

      expect(response.status).toBe(200);
      expect(wire.calls).toEqual([{ provider: 'openai', model: FREE_MODEL }]);
      expect(account.begin.mock.calls[0]![0]).toMatchObject({ model: FREE_MODEL });
      expect(response.headers.get('X-AGI-Resolved-Model')).toBe(FREE_MODEL);
      expect(response.headers.get(FALLBACK_REASON_HEADER)).toBeNull();
    },
  );

  it('never swaps a model the person picked', async () => {
    wire.replies = { openai: persistentOutage(), anthropic: [answer()] };

    const response = await send(FREE_MODEL);

    expect(response.status).toBeGreaterThanOrEqual(500);
    // One layer repeats a call, so a busy route is not asked twice as often.
    expect(wire.calls).toEqual(
      Array.from({ length: MAX_OVERLOAD_RETRIES }, () => ({
        provider: 'openai',
        model: FREE_MODEL,
      })),
    );
    expect(account.settle.mock.calls.at(-1)![0]).toMatchObject({ outcome: 'failed' });
  });

  it('leaves the turn where it is when the hold cannot cover the fallback', async () => {
    wire.replies = { openai: persistentOutage(), anthropic: [answer()] };
    const response = await send('auto', {
      messages: [{ role: 'user', content: `Shorten this: ${'word '.repeat(30_000)}` }],
    });

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(wire.calls.length).toBeGreaterThan(0);
    expect(wire.calls.map((call) => call.provider)).not.toContain('anthropic');
    expect(vi.mocked(logger.warn).mock.calls.map(([, message]) => message)).toContain(
      'Managed failover candidate skipped: the call could cost more than the turn holds on Free',
    );
  });

  it('never moves to a provider an operator paused for Free', async () => {
    paused = ['anthropic'];
    wire.replies = { openai: persistentOutage(), anthropic: [answer()] };

    const response = await send('auto');

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(wire.calls.map((call) => call.provider)).not.toContain('anthropic');
  });
});
