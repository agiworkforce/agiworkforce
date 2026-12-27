import type * as KeyValueModule from '@agiworkforce/key-value';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextRequest } from 'next/server';
import { getPlanMaxConcurrentTurns } from '@agiworkforce/types';
import {
  KEY_VALUE_PROVIDER_ENV,
  readUpstashCredentials,
  UPSTASH_REST_URL_ENV_NAMES,
  UPSTASH_REST_TOKEN_ENV_NAMES,
  type UpstashRedisLike,
} from '@agiworkforce/key-value';

beforeEach(() => {
  for (const name of [...UPSTASH_REST_URL_ENV_NAMES, ...UPSTASH_REST_TOKEN_ENV_NAMES]) {
    vi.stubEnv(name, undefined);
  }
});

afterEach(() => {
  // A fresh module graph stands for a fresh process here, and the runtime belongs to the process.
  Reflect.deleteProperty(globalThis, Symbol.for('agiworkforce.key-value.runtime'));
  vi.unstubAllEnvs();
});

const NO_SHARED_STORE = 'none';

const upstash = vi.hoisted(() => {
  const unexpectedCommand = () => {
    throw new Error('unexpected Redis command');
  };
  const pipeline = {
    get: vi.fn(unexpectedCommand),
    set: vi.fn(unexpectedCommand),
    incrby: vi.fn(unexpectedCommand),
    pexpire: vi.fn(unexpectedCommand),
    pexpireat: vi.fn(unexpectedCommand),
    hset: vi.fn(unexpectedCommand),
    hgetall: vi.fn(unexpectedCommand),
    zremrangebyscore: vi.fn(),
    zadd: vi.fn(),
    expire: vi.fn(),
    zrange: vi.fn(),
    exec: vi.fn(async (): Promise<unknown[]> => [0, 1, 1, ['turn']]),
  };
  for (const name of ['zremrangebyscore', 'zadd', 'expire', 'zrange'] as const) {
    pipeline[name].mockImplementation(() => pipeline);
  }
  const client = {
    get: vi.fn(unexpectedCommand),
    set: vi.fn(unexpectedCommand),
    del: vi.fn(unexpectedCommand),
    incrby: vi.fn(unexpectedCommand),
    hset: vi.fn(unexpectedCommand),
    hgetall: vi.fn(unexpectedCommand),
    sadd: vi.fn(unexpectedCommand),
    srem: vi.fn(unexpectedCommand),
    scard: vi.fn(unexpectedCommand),
    scan: vi.fn(unexpectedCommand),
    zremrangebyscore: vi.fn(async () => 0),
    zcard: vi.fn(async () => 0),
    zadd: vi.fn(async () => 1),
    zrem: vi.fn(async () => 1),
    expire: vi.fn(async () => 1),
    evalsha: vi.fn(async () => [1, 0]),
    eval: vi.fn(async () => [1, 0]),
    scriptLoad: vi.fn(async () => 'sha'),
    pipeline: vi.fn(() => pipeline),
  };
  return { pipeline, client: client satisfies UpstashRedisLike };
});

vi.mock('@agiworkforce/key-value', async (importOriginal) => {
  const actual = await importOriginal<typeof KeyValueModule>();
  return {
    ...actual,
    resolveKeyValueRuntime(options: Parameters<typeof actual.resolveKeyValueRuntime>[0] = {}) {
      const injectClient =
        actual.selectKeyValueProvider(options) === 'upstash' &&
        !options.upstashClient &&
        actual.readUpstashCredentials() !== null;
      return actual.resolveKeyValueRuntime(
        injectClient ? { ...options, upstashClient: upstash.client } : options,
      );
    },
  } satisfies typeof actual;
});

vi.mock('server-only', () => ({}));

const clerk = vi.hoisted(() => ({ verifyToken: vi.fn() }));
vi.mock('@clerk/backend', () => ({
  verifyToken: (...args: unknown[]) => clerk.verifyToken(...args),
}));
vi.mock('@clerk/nextjs/server', () => ({
  auth: async () => ({ userId: null }),
}));
const planLookup = vi.hoisted(() => ({
  query: vi.fn(async (): Promise<Array<{ user_id: string }>> => []),
  entitledPlanTier: vi.fn(async (): Promise<string> => 'free'),
}));
vi.mock('../server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getNeonDb: () => ({
    query: (...args: unknown[]) =>
      (planLookup.query as never as (...a: unknown[]) => unknown)(...args),
  }),
}));
vi.mock('../services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveEntitledPlanTier: (...args: unknown[]) =>
    (planLookup.entitledPlanTier as never as (...a: unknown[]) => unknown)(...args),
}));
vi.mock('../logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('../security-audit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logRateLimitExceeded: vi.fn(),
  BLOCK_APPEAL_PATH: '/support',
}));

const req = { headers: new Headers() } as unknown as NextRequest;

describe('rate-limit in-memory bucketing', () => {
  beforeEach(() => {
    vi.resetModules();
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    delete process.env['VERCEL_ENV'];
    // NODE_ENV is 'test' under vitest; the in-memory branch runs without the
    // production fail-closed short-circuit.
  });

  it('enforces a per-endpoint limit (chat-message: 20/min)', async () => {
    const { checkRateLimit } = await import('../rate-limit');
    const id = 'user:limit-enforced';

    for (let i = 0; i < 20; i++) {
      const r = await checkRateLimit(req, 'chat-message', id);
      expect(r.success).toBe(true);
    }
    const blocked = await checkRateLimit(req, 'chat-message', id);
    expect(blocked.success).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it("does not let one endpoint exhaust another endpoint's bucket (regression: shared-bucket 429 / lost assistant message)", async () => {
    const { checkRateLimit } = await import('../rate-limit');
    const id = 'user:cross-key-isolation';

    for (let i = 0; i < 25; i++) {
      const r = await checkRateLimit(req, 'me', id);
      expect(r.success).toBe(true);
    }

    const firstChatMessage = await checkRateLimit(req, 'chat-message', id);
    expect(firstChatMessage.success).toBe(true);
    expect(firstChatMessage.remaining).toBe(19);
  });

  it('keeps independent remaining counts per endpoint for the same identifier', async () => {
    const { checkRateLimit } = await import('../rate-limit');
    const id = 'user:independent-counts';

    const conv = await checkRateLimit(req, 'chat-conversation', id);
    const msg = await checkRateLimit(req, 'chat-message', id);

    expect(conv.limit).toBe(60);
    expect(conv.remaining).toBe(59);
    expect(msg.limit).toBe(20);
    expect(msg.remaining).toBe(19);
  });

  it('does not let chat read traffic consume the conversation mutation budget', async () => {
    const { checkRateLimit, resolveTierRateLimit } = await import('../rate-limit');
    const id = 'user:chat-read-isolation';
    const readLimit = resolveTierRateLimit('chat-conversation-read');

    expect(readLimit).toBeGreaterThan(resolveTierRateLimit('chat-conversation'));
    for (let i = 0; i < readLimit; i++) {
      expect((await checkRateLimit(req, 'chat-conversation-read', id)).success).toBe(true);
    }
    expect((await checkRateLimit(req, 'chat-conversation-read', id)).success).toBe(false);

    const creation = await checkRateLimit(req, 'chat-conversation', id);
    expect(creation.success).toBe(true);
    expect(creation.remaining).toBe(creation.limit - 1);
  });
});

describe('chat read rate-limit wiring', () => {
  it('routes conversation detail, branch list and sync pull to the read bucket', () => {
    for (const [path, handlerName] of [
      ['app/api/chat/conversations/[id]/route.ts', 'handleGetConversation'],
      ['app/api/chat/conversations/[id]/branches/route.ts', 'handleGet'],
      ['app/api/chat/sync/route.ts', 'handlePull'],
    ] as const) {
      const source = readFileSync(resolve(import.meta.dirname, '../..', path), 'utf8');
      const handler = source.split(`async function ${handlerName}`)[1];
      expect(handler).toBeDefined();
      expect(/withRateLimit\(request, '([^']+)'\)/.exec(handler!)?.[1]).toBe(
        'chat-conversation-read',
      );
    }
  });

  it('keeps conversation writes in the mutation bucket', () => {
    for (const [path, handlerName] of [
      ['app/api/chat/conversations/[id]/route.ts', 'handleUpdateConversation'],
      ['app/api/chat/conversations/[id]/route.ts', 'handleDeleteConversation'],
      ['app/api/chat/conversations/[id]/branches/route.ts', 'handleCreate'],
      ['app/api/chat/sync/route.ts', 'handlePush'],
    ] as const) {
      const source = readFileSync(resolve(import.meta.dirname, '../..', path), 'utf8');
      const handler = source.split(`async function ${handlerName}`)[1];
      expect(handler).toBeDefined();
      expect(/withRateLimit\(request, '([^']+)'\)/.exec(handler!)?.[1]).toBe('chat-conversation');
    }
  });
});

describe('tier-aware ceilings', () => {
  beforeEach(() => {
    vi.resetModules();
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    delete process.env['VERCEL_ENV'];
  });

  it('gives a paid tier more headroom than free on metered endpoints', async () => {
    const { resolveTierRateLimit } = await import('../rate-limit');

    for (const key of ['llm-completion', 'chat-message'] as const) {
      expect(resolveTierRateLimit(key, 'ultra')).toBeGreaterThan(resolveTierRateLimit(key, 'free'));
      expect(resolveTierRateLimit(key, 'premium')).toBeGreaterThan(
        resolveTierRateLimit(key, 'free'),
      );
    }
  });

  it('scales every metered ceiling with the concurrency the plan advertises', async () => {
    const { resolveTierRateLimit, rateLimitConfigs } = await import('../rate-limit');

    for (const tier of ['free', 'premium', 'max', 'ultra', 'team'] as const) {
      const advertised = getPlanMaxConcurrentTurns(tier);
      expect(advertised).not.toBeNull();

      for (const key of ['chat-message', 'llm-completion'] as const) {
        const ceiling = resolveTierRateLimit(key, tier);
        expect(ceiling).toBeGreaterThanOrEqual(advertised!);
        expect(ceiling).toBeGreaterThanOrEqual(rateLimitConfigs[key].limit * advertised!);
      }
    }
  });

  it('leaves the base ceiling in place for an absent or unknown tier', async () => {
    const { resolveTierRateLimit, rateLimitConfigs } = await import('../rate-limit');

    expect(resolveTierRateLimit('chat-message')).toBe(rateLimitConfigs['chat-message'].limit);
    expect(resolveTierRateLimit('chat-message', 'hobby')).toBe(
      rateLimitConfigs['chat-message'].limit,
    );
  });

  it('does not widen security or pre-auth limits for paid tiers', async () => {
    const { resolveTierRateLimit, rateLimitConfigs } = await import('../rate-limit');

    for (const key of ['2fa-verify', 'llm-completion-ip', 'api-key-create'] as const) {
      expect(resolveTierRateLimit(key, 'ultra')).toBe(rateLimitConfigs[key].limit);
    }
  });

  it('enforces the tier ceiling, not the base one, when a tier is supplied', async () => {
    const { checkRateLimit, resolveTierRateLimit, rateLimitConfigs } =
      await import('../rate-limit');
    const id = 'user:tier-enforced';
    const ceiling = resolveTierRateLimit('chat-message', 'ultra');
    expect(ceiling).toBeGreaterThan(rateLimitConfigs['chat-message'].limit);

    for (let i = 0; i < ceiling; i++) {
      const r = await checkRateLimit(req, 'chat-message', id, 'ultra');
      expect(r.success).toBe(true);
      expect(r.limit).toBe(ceiling);
    }

    const blocked = await checkRateLimit(req, 'chat-message', id, 'ultra');
    expect(blocked.success).toBe(false);
  });
});

describe('the plan of the authenticated caller sets the ceiling', () => {
  const baseCeiling = (key: 'chat-message' | 'llm-completion') => rateLimitConfigsOf(key);

  async function rateLimitConfigsOf(key: 'chat-message' | 'llm-completion') {
    const { rateLimitConfigs } = await import('../rate-limit');
    return rateLimitConfigs[key].limit;
  }

  beforeEach(() => {
    vi.resetModules();
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    delete process.env['VERCEL_ENV'];
    planLookup.query.mockReset().mockResolvedValue([]);
    planLookup.entitledPlanTier.mockReset().mockResolvedValue('free');
  });

  it('holds a free caller at the base ceiling', async () => {
    const { checkRateLimit } = await import('../rate-limit');

    const result = await checkRateLimit(req, 'chat-message', 'user:plan-free');

    expect(result.limit).toBe(await baseCeiling('chat-message'));
  });

  it('gives a paid caller the ceiling of their plan without any route passing planTier', async () => {
    planLookup.entitledPlanTier.mockResolvedValue('ultra');
    const { checkRateLimit, resolveTierRateLimit } = await import('../rate-limit');

    const result = await checkRateLimit(req, 'chat-message', 'user:plan-paid');

    expect(result.limit).toBe(resolveTierRateLimit('chat-message', 'ultra'));
    expect(result.limit).toBeGreaterThan(await baseCeiling('chat-message'));
    expect(planLookup.entitledPlanTier).toHaveBeenCalledWith(expect.anything(), 'plan-paid');
  });

  it('resolves the plan of the bearer who is verified when no identifier is given', async () => {
    clerk.verifyToken.mockResolvedValue({ sub: 'user_plan_bearer' });
    process.env['CLERK_SECRET_KEY'] = 'sk_test_rate_limit';
    process.env['NEXT_PUBLIC_APP_URL'] = 'https://app.agiworkforce.test';
    planLookup.entitledPlanTier.mockResolvedValue('premium');
    const { checkRateLimit, resolveTierRateLimit } = await import('../rate-limit');
    const bearer = {
      headers: new Headers({ authorization: 'Bearer a.clerk.jwt' }),
      url: 'https://agiworkforce.com/api/chat',
    } as unknown as NextRequest;

    const result = await checkRateLimit(bearer, 'llm-completion');

    expect(result.identifier).toBe('user:user_plan_bearer');
    expect(result.limit).toBe(resolveTierRateLimit('llm-completion', 'premium'));
  });

  it('resolves a provider subject through its identity mapping to the account', async () => {
    planLookup.query.mockResolvedValue([{ user_id: 'account-7' }]);
    planLookup.entitledPlanTier.mockResolvedValue('premium');
    const { checkRateLimit } = await import('../rate-limit');

    await checkRateLimit(req, 'chat-message', 'user:subject-7');

    expect(planLookup.entitledPlanTier).toHaveBeenCalledWith(expect.anything(), 'account-7');
  });

  it('keeps a plan the caller names and does not look one up', async () => {
    const { checkRateLimit, resolveTierRateLimit } = await import('../rate-limit');

    const result = await checkRateLimit(req, 'chat-message', 'user:plan-named', 'premium');

    expect(result.limit).toBe(resolveTierRateLimit('chat-message', 'premium'));
    expect(planLookup.entitledPlanTier).not.toHaveBeenCalled();
  });

  it.each([
    ['an unscaled endpoint', 'me', 'user:plan-unscaled'],
    ['an address bucket', 'chat-message', 'ip:203.0.113.9'],
  ] as const)('does not look a plan up for %s', async (_label, key, id) => {
    const { checkRateLimit } = await import('../rate-limit');

    await checkRateLimit(req, key, id);

    expect(planLookup.entitledPlanTier).not.toHaveBeenCalled();
  });

  it('answers repeat requests from one lookup', async () => {
    planLookup.entitledPlanTier.mockResolvedValue('premium');
    const { checkRateLimit } = await import('../rate-limit');

    await checkRateLimit(req, 'chat-message', 'user:plan-cached');
    await checkRateLimit(req, 'chat-message', 'user:plan-cached');
    await checkRateLimit(req, 'llm-completion', 'user:plan-cached');

    expect(planLookup.entitledPlanTier).toHaveBeenCalledTimes(1);
  });

  it('falls back to the base ceiling, and does not fail the request, when the plan cannot be read', async () => {
    planLookup.entitledPlanTier.mockRejectedValue(new Error('subscriptions unreachable'));
    const { checkRateLimit } = await import('../rate-limit');

    const result = await checkRateLimit(req, 'chat-message', 'user:plan-unreadable');

    expect(result.success).toBe(true);
    expect(result.limit).toBe(await baseCeiling('chat-message'));
  });

  it('does not hold the request longer than its lookup budget when the plan read stalls', async () => {
    vi.useFakeTimers();
    try {
      planLookup.entitledPlanTier.mockReturnValue(new Promise<string>(() => undefined));
      const { checkRateLimit } = await import('../rate-limit');

      const pending = checkRateLimit(req, 'chat-message', 'user:plan-stalled');
      await vi.advanceTimersByTimeAsync(600);
      const result = await pending;

      expect(result.limit).toBe(await baseCeiling('chat-message'));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('managed concurrent-turn ceiling', () => {
  const POLICY_ENV = 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY';
  const PAID_TIER = 'premium';
  const paidCeiling = getPlanMaxConcurrentTurns(PAID_TIER)!;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    upstash.pipeline.exec.mockResolvedValue([0, 1, 1, ['turn-1']]);
    upstash.client.zrem.mockResolvedValue(1);
    process.env['UPSTASH_REDIS_REST_URL'] = 'https://redis.invalid';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = 'token';
    process.env[KEY_VALUE_PROVIDER_ENV] = 'upstash';
    delete process.env[POLICY_ENV];
    delete process.env['VERCEL_ENV'];
  });

  afterEach(() => {
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    process.env[KEY_VALUE_PROVIDER_ENV] = NO_SHARED_STORE;
    delete process.env[POLICY_ENV];
  });

  it('admits and records a turn while Redis answers', async () => {
    expect(readUpstashCredentials()).toEqual({
      url: 'https://redis.invalid',
      token: 'token',
    });

    const { acquireManagedTurnSlot } = await import('../rate-limit');

    const result = await acquireManagedTurnSlot({
      userId: 'user-redis-up',
      planTier: PAID_TIER,
      turnId: 'turn-1',
    });

    expect(result.admitted).toBe(true);
    expect(result.limit).toBe(paidCeiling);
    expect(result.active).toBe(1);
    expect(upstash.client.pipeline).toHaveBeenCalledTimes(1);
    expect(upstash.pipeline.zadd).toHaveBeenCalledTimes(1);
    expect(upstash.pipeline.exec).toHaveBeenCalledTimes(1);
    expect(upstash.client.zrem).not.toHaveBeenCalled();
  });

  it('refuses a turn once the plan ceiling is full and gives its own slot back', async () => {
    const occupied = Array.from({ length: paidCeiling }, (_, index) => `turn-${index}`);
    upstash.pipeline.exec.mockResolvedValue([0, 1, 1, [...occupied, 'turn-2']]);
    const { acquireManagedTurnSlot } = await import('../rate-limit');

    const result = await acquireManagedTurnSlot({
      userId: 'user-at-ceiling',
      planTier: PAID_TIER,
      turnId: 'turn-2',
    });

    expect(result.admitted).toBe(false);
    expect(result.denial).toBe('ceiling-reached');
    expect(result.active).toBe(paidCeiling);
    expect(upstash.client.zrem).toHaveBeenCalledWith(expect.any(String), 'turn-2');
  });

  it('refuses the turn when Redis fails, instead of removing the ceiling', async () => {
    upstash.pipeline.exec.mockRejectedValue(new Error('redis unavailable'));
    const { acquireManagedTurnSlot } = await import('../rate-limit');

    const result = await acquireManagedTurnSlot({
      userId: 'user-redis-down',
      planTier: PAID_TIER,
      turnId: 'turn-3',
    });

    expect(result.admitted).toBe(false);
    expect(result.denial).toBe('limiter-unavailable');
    expect(result.slot).toBeNull();
  });

  it('admits the turn when the shared store reports its monthly quota exhausted', async () => {
    upstash.pipeline.exec.mockRejectedValue(
      new Error('Command failed: ERR max requests limit exceeded. Limit: 500000, Usage: 500002.'),
    );
    const { acquireManagedTurnSlot } = await import('../rate-limit');

    const result = await acquireManagedTurnSlot({
      userId: 'user-quota-exhausted',
      planTier: PAID_TIER,
      turnId: 'turn-quota',
    });

    expect(result.admitted).toBe(true);
    expect(result.denial).toBeUndefined();
  });

  it('limits per instance instead of blocking a fail-closed endpoint when the shared store quota is exhausted', async () => {
    const quota = new Error(
      'Command failed: ERR max requests limit exceeded. Limit: 500000, Usage: 500002.',
    );
    upstash.client.evalsha.mockRejectedValue(quota);
    upstash.client.eval.mockRejectedValue(quota);
    const { checkRateLimit } = await import('../rate-limit');
    const id = 'user:quota-exhausted';

    const first = await checkRateLimit(req, 'llm-completion', id);
    expect(first.success).toBe(true);
    expect(first.headers['X-RateLimit-Degraded']).toBe('shared-store-quota');

    let blocked = first;
    for (let i = 0; i < first.limit; i++) blocked = await checkRateLimit(req, 'llm-completion', id);
    expect(blocked.success).toBe(false);
  });

  it('refuses the turn when Redis is configured away entirely under a fail-closed policy', async () => {
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    process.env[KEY_VALUE_PROVIDER_ENV] = NO_SHARED_STORE;
    process.env[POLICY_ENV] = 'fail-closed';
    const { acquireManagedTurnSlot } = await import('../rate-limit');

    const result = await acquireManagedTurnSlot({
      userId: 'user-no-redis',
      planTier: PAID_TIER,
      turnId: 'turn-4',
    });

    expect(result.admitted).toBe(false);
    expect(result.denial).toBe('limiter-unavailable');
  });

  it('admits on a Redis failure only when an operator configured fail-open', async () => {
    process.env[POLICY_ENV] = 'fail-open';
    upstash.pipeline.exec.mockRejectedValue(new Error('redis unavailable'));
    const { acquireManagedTurnSlot } = await import('../rate-limit');

    const result = await acquireManagedTurnSlot({
      userId: 'user-fail-open',
      planTier: PAID_TIER,
      turnId: 'turn-5',
    });

    expect(result.admitted).toBe(true);
    expect(result.slot).not.toBeNull();
  });

  it('keeps a Redis-less dev box working without an explicit policy', async () => {
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    process.env[KEY_VALUE_PROVIDER_ENV] = NO_SHARED_STORE;
    const { acquireManagedTurnSlot } = await import('../rate-limit');

    const result = await acquireManagedTurnSlot({
      userId: 'user-dev',
      planTier: PAID_TIER,
      turnId: 'turn-6',
    });

    expect(result.admitted).toBe(true);
  });
});

describe('managed concurrent-turn ceiling that refuses on any outage', () => {
  const POLICY_ENV = 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY';
  const PAID_TIER = 'premium';

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    upstash.pipeline.exec.mockResolvedValue([0, 1, 1, ['turn-1']]);
    process.env['UPSTASH_REDIS_REST_URL'] = 'https://redis.invalid';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = 'token';
    process.env[KEY_VALUE_PROVIDER_ENV] = 'upstash';
    delete process.env[POLICY_ENV];
  });

  afterEach(() => {
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    process.env[KEY_VALUE_PROVIDER_ENV] = NO_SHARED_STORE;
    delete process.env[POLICY_ENV];
  });

  async function acquireRefusingOnOutage(turnId: string) {
    const { acquireManagedTurnSlot } = await import('../rate-limit');
    return acquireManagedTurnSlot({
      userId: `user-${turnId}`,
      planTier: PAID_TIER,
      turnId,
      outage: 'refuse',
    });
  }

  it('still admits and records a turn while Redis answers', async () => {
    const result = await acquireRefusingOnOutage('strict-up');

    expect(result.admitted).toBe(true);
    expect(upstash.pipeline.zadd).toHaveBeenCalledTimes(1);
  });

  it('refuses when the shared store quota is exhausted, where chat would admit', async () => {
    upstash.pipeline.exec.mockRejectedValue(
      new Error('Command failed: ERR max requests limit exceeded. Limit: 500000, Usage: 500002.'),
    );

    const result = await acquireRefusingOnOutage('strict-quota');

    expect(result.admitted).toBe(false);
    expect(result.denial).toBe('limiter-unavailable');
    expect(result.slot).toBeNull();
  });

  it('refuses on a Redis failure even when an operator configured fail-open', async () => {
    process.env[POLICY_ENV] = 'fail-open';
    upstash.pipeline.exec.mockRejectedValue(new Error('redis unavailable'));

    const result = await acquireRefusingOnOutage('strict-fail-open');

    expect(result.admitted).toBe(false);
    expect(result.denial).toBe('limiter-unavailable');
  });

  it('refuses on a Redis-less box that would otherwise run fail-open', async () => {
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    process.env[KEY_VALUE_PROVIDER_ENV] = NO_SHARED_STORE;

    const result = await acquireRefusingOnOutage('strict-no-redis');

    expect(result.admitted).toBe(false);
    expect(result.denial).toBe('limiter-unavailable');
  });
});

describe('rate-limit failure policy', () => {
  const POLICY_ENV = 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY';

  beforeEach(() => {
    vi.resetModules();
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    delete process.env['VERCEL_ENV'];
    delete process.env[POLICY_ENV];
  });

  afterEach(() => {
    delete process.env[POLICY_ENV];
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
  });

  it('defaults to fail-closed wherever Redis is configured', async () => {
    process.env['UPSTASH_REDIS_REST_URL'] = 'https://redis.invalid';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = 'token';
    const { resolveRedisOutagePolicy } = await import('../rate-limit');
    expect(resolveRedisOutagePolicy()).toBe('fail-closed');
  });

  it('leaves a Redis-less dev box fail-open', async () => {
    const { resolveRedisOutagePolicy } = await import('../rate-limit');
    expect(resolveRedisOutagePolicy()).toBe('fail-open');
  });

  it('honours an explicit choice and refuses to guess from a typo', async () => {
    process.env[POLICY_ENV] = 'fail-closed';
    const { resolveRedisOutagePolicy } = await import('../rate-limit');
    expect(resolveRedisOutagePolicy()).toBe('fail-closed');

    process.env[POLICY_ENV] = 'whatever';
    expect(resolveRedisOutagePolicy()).toBe('fail-closed');

    process.env[POLICY_ENV] = 'FAIL-OPEN';
    expect(resolveRedisOutagePolicy()).toBe('fail-open');
  });

  it('blocks a fail-closed endpoint when the shared limiter is gone', async () => {
    process.env[POLICY_ENV] = 'fail-closed';
    const { checkRateLimit } = await import('../rate-limit');

    const blocked = await checkRateLimit(req, 'llm-completion', 'user:no-limiter');
    expect(blocked.success).toBe(false);
    expect(blocked.headers['X-RateLimit-Error']).toBe('rate-limiter-unavailable');

    const allowed = await checkRateLimit(req, 'me', 'user:no-limiter');
    expect(allowed.success).toBe(true);
  });
});

describe('BILL-33, an automated block is auditable and appealable', () => {
  beforeEach(() => {
    vi.resetModules();
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    delete process.env['VERCEL_ENV'];
  });

  it('names the rule that blocked the caller and the page they can appeal on', async () => {
    const { withRateLimit } = await import('../rate-limit');
    const { logRateLimitExceeded } = await import('../security-audit');
    const request = {
      headers: new Headers(),
      url: 'https://agiworkforce.com/api/chat',
    } as unknown as NextRequest;

    let blocked: Response | null = null;
    for (let i = 0; i < 40 && blocked === null; i++) {
      blocked = await withRateLimit(request, 'chat-message', 'user:appeal-path');
    }

    expect(blocked).not.toBeNull();
    const body = await (blocked as Response).json();
    expect(body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(body.error.reason).toBe('rate_limit:chat-message');
    expect(body.error.appeal_path).toBe('/support');
    expect(logRateLimitExceeded).toHaveBeenCalledWith(
      request,
      'user:appeal-path',
      'appeal-path',
      'rate_limit:chat-message',
    );
  });
});

describe('verified-user bucketing binds Clerk tokens to an authorized party', () => {
  const savedAppUrl = process.env['NEXT_PUBLIC_APP_URL'];
  const savedParties = process.env['CLERK_AUTHORIZED_PARTIES'];

  beforeEach(() => {
    vi.resetModules();
    clerk.verifyToken.mockReset();
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    delete process.env['VERCEL_ENV'];
    delete process.env['CLERK_AUTHORIZED_PARTIES'];
    process.env['CLERK_SECRET_KEY'] = 'sk_test_rate_limit';
    process.env['NEXT_PUBLIC_APP_URL'] = 'https://app.agiworkforce.test';
  });

  afterEach(() => {
    if (savedAppUrl === undefined) delete process.env['NEXT_PUBLIC_APP_URL'];
    else process.env['NEXT_PUBLIC_APP_URL'] = savedAppUrl;
    if (savedParties === undefined) delete process.env['CLERK_AUTHORIZED_PARTIES'];
    else process.env['CLERK_AUTHORIZED_PARTIES'] = savedParties;
  });

  function bearerRequest(token: string): NextRequest {
    return {
      headers: new Headers({ authorization: `Bearer ${token}` }),
      url: 'https://agiworkforce.com/api/chat',
    } as unknown as NextRequest;
  }

  it('passes the deployment origin as authorizedParties when CLERK_AUTHORIZED_PARTIES is unset', async () => {
    clerk.verifyToken.mockResolvedValue({ sub: 'user_rl_1' });
    const { checkRateLimit } = await import('../rate-limit');

    const result = await checkRateLimit(bearerRequest('a.clerk.jwt'), 'chat-message');

    expect(result.identifier).toBe('user:user_rl_1');
    expect(clerk.verifyToken).toHaveBeenCalledWith('a.clerk.jwt', {
      secretKey: 'sk_test_rate_limit',
      authorizedParties: ['https://app.agiworkforce.test'],
    });
  });

  it('passes the configured allowlist when CLERK_AUTHORIZED_PARTIES is set', async () => {
    process.env['CLERK_AUTHORIZED_PARTIES'] = 'https://app.example.com, https://admin.example.com';
    clerk.verifyToken.mockResolvedValue({ sub: 'user_rl_2' });
    const { checkRateLimit } = await import('../rate-limit');

    await checkRateLimit(bearerRequest('b.clerk.jwt'), 'chat-message');

    expect(clerk.verifyToken).toHaveBeenCalledWith('b.clerk.jwt', {
      secretKey: 'sk_test_rate_limit',
      authorizedParties: ['https://app.example.com', 'https://admin.example.com'],
    });
  });

  it('does not verify the token at all when no authorized party can be resolved', async () => {
    delete process.env['NEXT_PUBLIC_APP_URL'];
    clerk.verifyToken.mockResolvedValue({ sub: 'user_rl_3' });
    const { checkRateLimit } = await import('../rate-limit');

    const result = await checkRateLimit(bearerRequest('c.clerk.jwt'), 'chat-message');

    expect(clerk.verifyToken).not.toHaveBeenCalled();
    expect(result.identifier).not.toBe('user:user_rl_3');
  });

  it('buckets a signed CLI or IDE token by its user, not by the network it came from', async () => {
    const savedSecret = process.env['JWT_SECRET'];
    process.env['JWT_SECRET'] = 'rate-limit-developer-secret';
    try {
      const { issueDeveloperToken } = await import('../server/developer-token');
      const { accessToken } = issueDeveloperToken({ userId: 'user_dev_1' });
      const { checkRateLimit } = await import('../rate-limit');

      const result = await checkRateLimit(bearerRequest(accessToken), 'chat-conversation');

      expect(result.identifier).toBe('user:user_dev_1');
      expect(clerk.verifyToken).not.toHaveBeenCalled();
    } finally {
      if (savedSecret === undefined) delete process.env['JWT_SECRET'];
      else process.env['JWT_SECRET'] = savedSecret;
    }
  });

  it('keeps a token whose developer signature does not verify off the user bucket', async () => {
    const savedSecret = process.env['JWT_SECRET'];
    process.env['JWT_SECRET'] = 'rate-limit-developer-secret';
    try {
      const { checkRateLimit } = await import('../rate-limit');
      const result = await checkRateLimit(
        bearerRequest('not.a.developer-token'),
        'chat-conversation',
      );
      expect(result.identifier.startsWith('user:')).toBe(false);
    } finally {
      if (savedSecret === undefined) delete process.env['JWT_SECRET'];
      else process.env['JWT_SECRET'] = savedSecret;
    }
  });
});

describe('run-following has a bucket of its own', () => {
  beforeEach(() => {
    vi.resetModules();
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    delete process.env['VERCEL_ENV'];
  });

  // Run-following polls once every few seconds for the whole length of a turn.
  // Sharing the 30/min `llm-completion` bucket meant one dropped stream refused
  // the reconnect AND the user's next message, so a single user could lock
  // themselves out of chat by having a stream drop once.
  it('does not share the chat-send ceiling', async () => {
    const { rateLimitConfigs } = await import('../rate-limit');

    expect(rateLimitConfigs['agent-run-follow'].limit).toBeGreaterThan(
      rateLimitConfigs['llm-completion'].limit,
    );
  });

  it('fails open, because refusing a reconnect strands a run that is still going', async () => {
    const { rateLimitConfigs } = await import('../rate-limit');

    expect(rateLimitConfigs['agent-run-follow'].failClosed).toBe(false);
  });

  it('counts separately from the chat-send bucket for one identifier', async () => {
    const { checkRateLimit } = await import('../rate-limit');

    for (let call = 0; call < 30; call++) {
      await checkRateLimit(req, 'llm-completion', 'user:follow-1');
    }
    const follow = await checkRateLimit(req, 'agent-run-follow', 'user:follow-1');

    expect(follow.success).toBe(true);
  });
});

describe('a large file status poll has a bucket of its own', () => {
  beforeEach(() => {
    vi.resetModules();
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    delete process.env['VERCEL_ENV'];
  });

  it('allows 120 status reads and cancels a minute and fails open', async () => {
    const { rateLimitConfigs } = await import('../rate-limit');

    expect(rateLimitConfigs['uploads-intake-status']).toEqual({
      limit: 120,
      window: '1 m',
      failClosed: false,
    });
  });

  it('counts separately from creating uploads for one identifier', async () => {
    const { checkRateLimit, rateLimitConfigs } = await import('../rate-limit');

    for (let call = 0; call < rateLimitConfigs['uploads-presign'].limit; call++) {
      await checkRateLimit(req, 'uploads-presign', 'user:intake-1');
    }
    const status = await checkRateLimit(req, 'uploads-intake-status', 'user:intake-1');

    expect(status.success).toBe(true);
  });
});

describe('the feedback route has a ceiling wider than the report one', () => {
  beforeEach(() => {
    vi.resetModules();
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    delete process.env['VERCEL_ENV'];
  });

  // A thumbs-down with a reason is two requests, so sharing the general feedback
  // ceiling let a handful of ratings lock a user out of reporting a real bug.
  it('admits more requests than general feedback submissions over the same window', async () => {
    const { rateLimitConfigs } = await import('../rate-limit');

    expect(rateLimitConfigs['feedback'].limit).toBeGreaterThan(
      rateLimitConfigs['mobile-feedback'].limit,
    );
    expect(rateLimitConfigs['feedback'].window).toBe(rateLimitConfigs['mobile-feedback'].window);
  });

  it('counts separately from general feedback for one identifier', async () => {
    const { checkRateLimit, rateLimitConfigs } = await import('../rate-limit');

    for (let call = 0; call < rateLimitConfigs['mobile-feedback'].limit; call++) {
      await checkRateLimit(req, 'mobile-feedback', 'user:rating-1');
    }
    const rating = await checkRateLimit(req, 'feedback', 'user:rating-1');

    expect(rating.success).toBe(true);
  });
});

describe('the bug report mail ceiling shared by every reporter', () => {
  const POLICY_ENV = 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY';
  const GLOBAL = 'bug-report-email:all-reporters';

  const withSharedStore = () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.invalid');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'token');
    vi.stubEnv(KEY_VALUE_PROVIDER_ENV, 'upstash');
  };

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    upstash.client.evalsha.mockResolvedValue([1, 0]);
    upstash.client.eval.mockResolvedValue([1, 0]);
    vi.stubEnv(KEY_VALUE_PROVIDER_ENV, NO_SHARED_STORE);
    vi.stubEnv('VERCEL_ENV', undefined);
    vi.stubEnv(POLICY_ENV, undefined);
  });

  it('caps every reporter together more widely than one reporter, over the same hour, failing closed', async () => {
    const { rateLimitConfigs } = await import('../rate-limit');
    const shared = rateLimitConfigs['bug-report-email-global'];

    expect(shared.limit).toBeGreaterThan(rateLimitConfigs['bug-report-email'].limit);
    expect(shared.window).toBe(rateLimitConfigs['bug-report-email'].window);
    expect(shared.failClosed).toBe(true);
  });

  it('marks an answer the shared store counted', async () => {
    withSharedStore();
    const { checkRateLimit } = await import('../rate-limit');

    const info = await checkRateLimit(req, 'bug-report-email-global', GLOBAL);

    expect(upstash.client.evalsha.mock.calls.length + upstash.client.eval.mock.calls.length).toBe(
      1,
    );
    expect(info.success).toBe(true);
    expect(info.identifier).toBe(GLOBAL);
    expect(info.countedBySharedStore).toBe(true);
  });

  it('leaves the mark off a count kept by the process-local memory store', async () => {
    vi.stubEnv(KEY_VALUE_PROVIDER_ENV, 'memory');
    const { checkRateLimit } = await import('../rate-limit');

    const info = await checkRateLimit(req, 'bug-report-email-global', GLOBAL);

    expect(info.success).toBe(true);
    expect(info.headers['X-RateLimit-Limit']).toBeDefined();
    expect(info.countedBySharedStore).toBeUndefined();
  });

  it('leaves the mark off the in-memory count taken when the store quota is exhausted', async () => {
    withSharedStore();
    const quota = new Error(
      'Command failed: ERR max requests limit exceeded. Limit: 500000, Usage: 500002.',
    );
    upstash.client.evalsha.mockRejectedValue(quota);
    upstash.client.eval.mockRejectedValue(quota);
    const { checkRateLimit } = await import('../rate-limit');

    const info = await checkRateLimit(req, 'bug-report-email-global', GLOBAL);

    expect(info.success).toBe(true);
    expect(info.countedBySharedStore).toBeUndefined();
  });

  it('leaves the mark off a limiter error let through by a fail-open policy', async () => {
    withSharedStore();
    vi.stubEnv(POLICY_ENV, 'fail-open');
    upstash.client.evalsha.mockRejectedValue(new Error('redis unavailable'));
    upstash.client.eval.mockRejectedValue(new Error('redis unavailable'));
    const { checkRateLimit } = await import('../rate-limit');

    const info = await checkRateLimit(req, 'bug-report-email-global', GLOBAL);

    expect(info.success).toBe(true);
    expect(info.countedBySharedStore).toBeUndefined();
  });

  it('leaves the mark off the in-memory count on a store-less box under a fail-open policy', async () => {
    const { checkRateLimit } = await import('../rate-limit');

    const info = await checkRateLimit(req, 'bug-report-email-global', GLOBAL);

    expect(info.success).toBe(true);
    expect(info.countedBySharedStore).toBeUndefined();
  });

  it('refuses both mail buckets when the shared limiter is gone under a fail-closed policy', async () => {
    vi.stubEnv(POLICY_ENV, 'fail-closed');
    const { checkRateLimit } = await import('../rate-limit');

    const reporter = await checkRateLimit(req, 'bug-report-email', 'user:no-limiter');
    const shared = await checkRateLimit(req, 'bug-report-email-global', GLOBAL);

    expect(reporter.success).toBe(false);
    expect(shared.success).toBe(false);
    expect(shared.headers['X-RateLimit-Error']).toBe('rate-limiter-unavailable');
  });
});

describe('non-production rate-limit scale', () => {
  const SCALE_ENV = 'AGI_RATE_LIMIT_SCALE';
  const SCALE = 50;
  const PRODUCTION_ENV = {
    VERCEL_ENV: 'production',
    UPSTASH_REDIS_REST_URL: 'https://redis.invalid',
    UPSTASH_REDIS_REST_TOKEN: 'token',
  };

  function clearEnv(): void {
    delete process.env[SCALE_ENV];
    for (const name of Object.keys(PRODUCTION_ENV)) delete process.env[name];
  }

  beforeEach(() => {
    vi.resetModules();
    clearEnv();
  });

  afterEach(clearEnv);

  it('widens a tier-scaled and a flat ceiling alike outside production', async () => {
    const unscaled = await import('../rate-limit');
    const tiered = unscaled.resolveTierRateLimit('chat-message', 'free');
    const flat = unscaled.resolveTierRateLimit('me');

    vi.resetModules();
    process.env[SCALE_ENV] = String(SCALE);
    const scaled = await import('../rate-limit');

    expect(scaled.resolveTierRateLimit('chat-message', 'free')).toBe(tiered * SCALE);
    expect(scaled.resolveTierRateLimit('me')).toBe(flat * SCALE);
  });

  it('leaves a guest’s daily count at the number the page states', async () => {
    process.env[SCALE_ENV] = String(SCALE);
    const { resolveTierRateLimit, rateLimitConfigs } = await import('../rate-limit');

    expect(resolveTierRateLimit('guest-chat-device')).toBe(
      rateLimitConfigs['guest-chat-device'].limit,
    );
  });

  it('lets a scaled ceiling absorb a burst the configured one refuses', async () => {
    process.env[SCALE_ENV] = String(SCALE);
    const { checkRateLimit, rateLimitConfigs } = await import('../rate-limit');
    const id = 'user:scaled-burst';

    for (let i = 0; i < rateLimitConfigs['chat-message'].limit + 1; i++) {
      const result = await checkRateLimit(req, 'chat-message', id);
      expect(result.success).toBe(true);
    }
  });

  it('ignores the scale under a production runtime', async () => {
    Object.assign(process.env, PRODUCTION_ENV);
    const unscaled = await import('../rate-limit');
    const tiered = unscaled.resolveTierRateLimit('chat-message', 'free');
    const flat = unscaled.resolveTierRateLimit('me');

    vi.resetModules();
    Object.assign(process.env, PRODUCTION_ENV);
    process.env[SCALE_ENV] = String(SCALE);
    const scaled = await import('../rate-limit');

    expect(scaled.resolveTierRateLimit('chat-message', 'free')).toBe(tiered);
    expect(scaled.resolveTierRateLimit('me')).toBe(flat);
  });

  it('falls back to the configured ceilings for a value that is not a positive integer', async () => {
    const unscaled = await import('../rate-limit');
    const flat = unscaled.resolveTierRateLimit('me');

    for (const value of ['', 'abc', '0', '-5', '2.5', '10x']) {
      vi.resetModules();
      process.env[SCALE_ENV] = value;
      const { resolveTierRateLimit } = await import('../rate-limit');
      expect(resolveTierRateLimit('me')).toBe(flat);
    }
  });
});

describe('a production runtime refuses per-process rate limiting (A-F301)', () => {
  const PRODUCTION_ENV = {
    VERCEL_ENV: 'production',
    UPSTASH_REDIS_REST_URL: 'https://redis.invalid',
    UPSTASH_REDIS_REST_TOKEN: 'token',
  };

  beforeEach(() => {
    vi.resetModules();
    for (const [name, value] of Object.entries(PRODUCTION_ENV)) vi.stubEnv(name, value);
  });

  it('refuses to load with the memory provider even when Redis credentials are present', async () => {
    vi.stubEnv(KEY_VALUE_PROVIDER_ENV, 'memory');

    await expect(import('../rate-limit')).rejects.toThrow(
      /SEV-WEB-13[\s\S]*AGI_KV_PROVIDER=memory/,
    );
  });

  it('refuses the memory provider in any letter case', async () => {
    vi.stubEnv(KEY_VALUE_PROVIDER_ENV, 'MEMORY');

    await expect(import('../rate-limit')).rejects.toThrow(/SEV-WEB-13/);
  });

  it('loads with a shared provider', async () => {
    vi.stubEnv(KEY_VALUE_PROVIDER_ENV, 'upstash');

    await expect(import('../rate-limit')).resolves.toHaveProperty('checkRateLimit');
  });

  describe('on a server of our own', () => {
    beforeEach(() => {
      vi.stubEnv('VERCEL_ENV', '');
      vi.stubEnv('AGI_DEPLOY_ENV', 'production');
      vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
      vi.stubEnv(KEY_VALUE_PROVIDER_ENV, 'redis');
    });

    it('loads with its own Redis server and stays fail-closed', async () => {
      vi.stubEnv('AGI_KV_REDIS_URL', 'redis://redis.invalid:6379');

      const limiter = await import('../rate-limit');
      expect(limiter.resolveRedisOutagePolicy()).toBe('fail-closed');
    });

    it('refuses to load when the Redis address is missing', async () => {
      vi.stubEnv('AGI_KV_REDIS_URL', '');

      await expect(import('../rate-limit')).rejects.toThrow(/SEV-WEB-13[\s\S]*AGI_KV_REDIS_URL/);
    });
  });

  it('loads with the memory provider outside production', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv(KEY_VALUE_PROVIDER_ENV, 'memory');

    await expect(import('../rate-limit')).resolves.toHaveProperty('checkRateLimit');
  });
});

describe('managed turn slot age-out', () => {
  // A slot is normally released by the stream pipe's `finally`. Nothing runs a
  // `finally` when the platform kills the function at its maxDuration, so the
  // age-out is the only thing that frees the slot, and at 15 minutes it locked
  // a free user out of chat six times longer than a turn can legally run.
  it('ages out just above the chat route maxDuration, not minutes later', async () => {
    const routeSource = readFileSync(
      resolve(process.cwd(), 'app/api/llm/v1/chat/completions/route.ts'),
      'utf8',
    );
    const routeMaxDurationSeconds = Number(
      /export const maxDuration = (\d+)/.exec(routeSource)?.[1],
    );
    const limiterSource = readFileSync(resolve(process.cwd(), 'lib/rate-limit.ts'), 'utf8');
    const ttlSeconds = Number(
      /const MANAGED_TURN_SLOT_TTL_SECONDS = (\d+)/.exec(limiterSource)?.[1],
    );

    expect(routeMaxDurationSeconds).toBeGreaterThan(0);
    expect(ttlSeconds).toBeGreaterThan(routeMaxDurationSeconds);
    expect(ttlSeconds).toBeLessThan(routeMaxDurationSeconds * 2);
  });
});

describe('image job status and cancel have a bucket of their own', () => {
  beforeEach(() => {
    vi.resetModules();
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    delete process.env['VERCEL_ENV'];
  });

  it('allows more than one two-second poller, fails open and is not tier scaled', async () => {
    const { rateLimitConfigs, resolveTierRateLimit } = await import('../rate-limit');

    expect(rateLimitConfigs['image-status'].limit).toBeGreaterThan(30);
    expect(rateLimitConfigs['image-status'].failClosed).toBe(false);
    expect(resolveTierRateLimit('image-status', 'max')).toBe(resolveTierRateLimit('image-status'));
  });

  it('keeps answering polls after the generation budget is spent', async () => {
    const { checkRateLimit, rateLimitConfigs } = await import('../rate-limit');

    for (let call = 0; call < rateLimitConfigs['image-generation'].limit; call++) {
      await checkRateLimit(req, 'image-generation', 'user:image-1');
    }
    const generation = await checkRateLimit(req, 'image-generation', 'user:image-1');
    expect(generation.success).toBe(false);

    for (let call = 0; call < 30; call++) {
      const poll = await checkRateLimit(req, 'image-status', 'user:image-1');
      expect(poll.success).toBe(true);
    }
  });
});
