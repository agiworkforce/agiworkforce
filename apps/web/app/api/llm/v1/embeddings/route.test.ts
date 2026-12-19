import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { requireProviderDefaultModel, type PricedModel } from '@agiworkforce/types';
import { MODEL_MAY_TRAIN_MESSAGE } from '@/lib/server/provider-training-opt-out';
type ScanModule0 = typeof import('@/lib/server/neon-db');
type SideCallTrainingPolicyModule = typeof import('@/lib/server/side-call-training-policy');

const CHAT_MODEL = requireProviderDefaultModel('anthropic');

const mocks = vi.hoisted(() => {
  const markStarted = vi.fn(async (_reservation: { reservationId?: string }) => undefined);
  return {
    requireUser: vi.fn(async () => 'user-1'),
    reserve: vi.fn(async () => ({ reservationId: 'reservation-1' })),
    markStarted,
    // finalize_managed_usage_request_microusd refuses to complete a request the
    // provider was never marked as started on, and the service throws on that.
    finalize: vi.fn(async (input: { reservationId?: string; outcome: string }) => {
      const started = markStarted.mock.calls.some(
        ([reservation]) => reservation.reservationId === input.reservationId,
      );
      if (input.outcome === 'completed' && !started) {
        throw new Error('Managed usage billing returned an invalid finalization.');
      }
      return {};
    }),
    getSubscription: vi.fn(async () => ({ plan_tier: 'premium', status: 'active' })),
    fetch: vi.fn(),
    providerAllowed: vi.fn(async (..._args: unknown[]) => true),
  };
});

vi.mock('server-only', () => ({}));
type AdultEligibilityModule = typeof import('@/lib/server/adult-eligibility');
const ageDecision = vi.hoisted(() => ({
  row: { adult_eligibility_outcome: 'eligible', adult_eligibility_minimum_age: 18 } as {
    adult_eligibility_outcome: string | null;
    adult_eligibility_minimum_age: number | null;
  },
  unreadable: false,
  asked: [] as string[],
}));
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => {
  const actual = await importOriginal<AdultEligibilityModule>();
  return {
    ...actual,
    readAdultEligibilityState: async (userId: string) => {
      ageDecision.asked.push(userId);
      if (ageDecision.unreadable) throw new Error('adult eligibility unreadable');
      return actual.adultEligibilityStateOf(ageDecision.row);
    },
  };
});
beforeEach(() => {
  ageDecision.row = { adult_eligibility_outcome: 'eligible', adult_eligibility_minimum_age: 18 };
  ageDecision.unreadable = false;
  ageDecision.asked = [];
});
vi.mock('@/lib/server/side-call-training-policy', async (importOriginal) => ({
  ...(await importOriginal<SideCallTrainingPolicyModule>()),
  sideCallProviderAllowed: (...args: unknown[]) => mocks.providerAllowed(...args),
}));
vi.mock('@/lib/server/neon-chat', () => ({
  requireCurrentUserId: () => mocks.requireUser(),
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => {
    const { createDatabaseAdapterFake } = await import('@/test/database-adapter-fake');
    return { userId: 'user-1', db: createDatabaseAdapterFake() };
  }),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const { createDatabaseAdapterFake } = await import('@/test/database-adapter-fake');
  return {
    ...(await importOriginal<ScanModule0>()),
    getNeonDb: () => createDatabaseAdapterFake(),
  };
});
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: () => mocks.getSubscription() },
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    reserveManagedUsageRequest: (...args: unknown[]) =>
      (mocks.reserve as unknown as (...a: unknown[]) => unknown)(...args),
    finalizeManagedUsageRequest: (...args: unknown[]) =>
      (mocks.finalize as unknown as (...a: unknown[]) => unknown)(...args),
    markManagedUsageProviderStarted: (...args: unknown[]) =>
      (mocks.markStarted as unknown as (...a: unknown[]) => unknown)(...args),
  };
});

const { POST } = await import('./route');
const { estimateEmbeddingCostCents } = await import('@/lib/services/retrieval-embedding-service');

const KEY = 'agi.embeddings.web.1234567890ab';
const PROVIDER_ROOT = 'https://generativelanguage.googleapis.com/';

function isProviderCall(call: unknown[]): boolean {
  return String(call[0]).startsWith(PROVIDER_ROOT);
}

function providerCalls(): unknown[][] {
  return mocks.fetch.mock.calls.filter(isProviderCall);
}

function firstProviderCallOrder(): number | undefined {
  const index = mocks.fetch.mock.calls.findIndex(isProviderCall);
  return index < 0 ? undefined : mocks.fetch.mock.invocationCallOrder[index];
}

function post(body: unknown, headers: Record<string, string> = { 'Idempotency-Key': KEY }) {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/embeddings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function googleReturns(vectors: number[][]) {
  mocks.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({ embeddings: vectors.map((values) => ({ values })) }),
    text: async () => '',
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env['GOOGLE_API_KEY'] = 'test-key';
  mocks.reserve.mockResolvedValue({ reservationId: 'reservation-1' } as never);
  mocks.getSubscription.mockResolvedValue({ plan_tier: 'premium', status: 'active' } as never);
  mocks.providerAllowed.mockResolvedValue(true);
  vi.stubGlobal('fetch', mocks.fetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env['GOOGLE_API_KEY'];
});

describe('POST /api/llm/v1/embeddings, managed compute kill switch', () => {
  it('refuses before reserving or calling the provider when the kill switch is engaged', async () => {
    vi.stubEnv('AGI_MANAGED_COMPUTE_PRIVATE_BETA', '0');
    try {
      const response = await POST(post({ input: ['first'] }));
      expect(response.status).toBe(403);
      expect(mocks.reserve).not.toHaveBeenCalled();
      expect(mocks.fetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('POST /api/llm/v1/embeddings, Only use models that do not train on your chats', () => {
  it('refuses before reserving or calling a provider the user keeps their content away from', async () => {
    mocks.providerAllowed.mockResolvedValue(false);

    const response = await POST(post({ input: ['first'] }));

    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('model_may_train');
    expect(body.error.message).toBe(MODEL_MAY_TRAIN_MESSAGE);
    expect(mocks.providerAllowed).toHaveBeenCalledWith(null, 'user-1', expect.any(String));
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(providerCalls()).toHaveLength(0);
  });
});

describe('POST /api/llm/v1/embeddings, adult eligibility', () => {
  const LEGACY_MINIMUM_AGE = 13;

  function expectNothingReservedOrSent() {
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.markStarted).not.toHaveBeenCalled();
    expect(providerCalls()).toHaveLength(0);
  }

  it.each([
    ['has never been asked its age', null, null],
    ['was admitted under the earlier 13 and over rule', 'eligible', LEGACY_MINIMUM_AGE],
  ])('refuses a signed-in client that %s, reserving and sending nothing', async (_l, o, m) => {
    ageDecision.row = { adult_eligibility_outcome: o, adult_eligibility_minimum_age: m };

    const response = await POST(post({ input: ['first'] }));

    expect(response.status).toBe(403);
    const body = (await response.json()) as {
      error: { code: string };
      review_url: string;
      minimum_age: number;
    };
    expect(body.error.code).toBe('age_confirmation_required');
    expect(body.review_url).toBe('https://agiworkforce.com/login/complete?redirectTo=%2Fchat');
    expect(body.minimum_age).toBe(18);
    expect(ageDecision.asked).toEqual(['user-1']);
    expectNothingReservedOrSent();
  });

  it('refuses an account that declared an age under the minimum', async () => {
    ageDecision.row = {
      adult_eligibility_outcome: 'ineligible',
      adult_eligibility_minimum_age: 18,
    };

    const response = await POST(post({ input: ['first'] }));

    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'age_ineligible',
    );
    expectNothingReservedOrSent();
  });

  it('refuses with 503 when the decision cannot be read', async () => {
    ageDecision.unreadable = true;

    const response = await POST(post({ input: ['first'] }));

    expect(response.status).toBe(503);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'age_eligibility_unavailable',
    );
    expectNothingReservedOrSent();
  });
});

describe('POST /api/llm/v1/embeddings, success', () => {
  it('returns one indexed embedding per input', async () => {
    googleReturns([
      [0.1, 0.2],
      [0.3, 0.4],
    ]);

    const response = await POST(post({ input: ['first', 'second'] }));
    const body = (await response.json()) as {
      object: string;
      data: Array<{ index: number; embedding: number[] }>;
    };

    expect(response.status).toBe(200);
    expect(body.object).toBe('list');
    expect(body.data).toHaveLength(2);
    expect(body.data.map((entry) => entry.index)).toEqual([0, 1]);
    expect(body.data[1]!.embedding).toEqual([0.3, 0.4]);
  });

  it('accepts a single string and still returns the array form', async () => {
    googleReturns([[0.1]]);

    const body = (await (await POST(post({ input: 'hello' }))).json()) as { data: unknown[] };

    expect(body.data).toHaveLength(1);
  });

  it('settles the reservation as completed and answers', async () => {
    googleReturns([[0.1]]);

    const response = await POST(post({ input: 'hello' }));

    expect(response.status).toBe(200);
    expect(mocks.finalize).toHaveBeenCalledTimes(1);
    expect((mocks.finalize.mock.calls[0] as unknown[])[0]).toMatchObject({ outcome: 'completed' });
  });

  it('marks the provider as started before calling it, so the turn can be billed', async () => {
    googleReturns([[0.1]]);

    await POST(post({ input: 'hello' }));

    const providerCallOrder = firstProviderCallOrder();
    expect(mocks.markStarted).toHaveBeenCalledWith(
      expect.objectContaining({ reservationId: 'reservation-1' }),
    );
    expect(mocks.markStarted.mock.invocationCallOrder[0]!).toBeLessThan(providerCallOrder!);
  });

  it('reserves before calling the provider', async () => {
    googleReturns([[0.1]]);

    await POST(post({ input: 'hello' }));

    expect(mocks.reserve).toHaveBeenCalled();
    const providerCallOrder = firstProviderCallOrder();
    expect(providerCallOrder).toBeDefined();
    expect(mocks.reserve.mock.invocationCallOrder[0]!).toBeLessThan(providerCallOrder!);
  });
});

describe('POST /api/llm/v1/embeddings, token count (S-F115)', () => {
  it('reserves and settles dense-script input at no fewer tokens than characters', async () => {
    googleReturns([[0.1]]);
    const input = '漢'.repeat(1_000);

    const response = await POST(post({ input }));

    expect(response.status).toBe(200);
    const reserved = (mocks.reserve.mock.calls[0] as unknown[])[0] as {
      estimatedCostMicrousd: number;
    };
    const settled = (mocks.finalize.mock.calls[0] as unknown[])[0] as {
      actualCostMicrousd: number;
      usage: { promptTokens: number };
    };
    expect(settled.usage.promptTokens).toBeGreaterThanOrEqual(1_000);
    const body = (await response.json()) as { usage: { prompt_tokens: number } };
    expect(body.usage.prompt_tokens).toBe(settled.usage.promptTokens);
    expect(reserved.estimatedCostMicrousd).toBe(settled.actualCostMicrousd);
  });

  it('keeps the count of plain ASCII input at a quarter of its characters', async () => {
    googleReturns([[0.1]]);

    const response = await POST(post({ input: 'a'.repeat(1_000) }));

    const body = (await response.json()) as { usage: { prompt_tokens: number } };
    expect(body.usage.prompt_tokens).toBe(250);
  });
});

describe('embedding pricing contract', () => {
  it('uses strict ordered catalog tiers and returns ledger cents', () => {
    const model: PricedModel = {
      inputCost: 1_000_000,
      outputCost: 0,
      inputTokenPricingTiers: [
        { thresholdTokens: 10, inputCost: 2_000_000, outputCost: 0 },
        { thresholdTokens: 20, inputCost: 3_000_000, outputCost: 0 },
      ],
    };
    const pricedAt = new Date('2030-01-01T00:00:00Z');

    expect(estimateEmbeddingCostCents(model, 10, pricedAt)).toBe(1_000);
    expect(estimateEmbeddingCostCents(model, 11, pricedAt)).toBe(2_200);
    expect(estimateEmbeddingCostCents(model, 20, pricedAt)).toBe(4_000);
    expect(estimateEmbeddingCostCents(model, 21, pricedAt)).toBe(6_300);
  });
});

describe('POST /api/llm/v1/embeddings, billing on failure', () => {
  it('releases the reservation when the provider fails', async () => {
    mocks.fetch.mockResolvedValue({ ok: false, status: 500, text: async () => 'boom' });

    const response = await POST(post({ input: 'hello' }));
    expect(response.status).toBe(503);

    expect(mocks.finalize).toHaveBeenCalledTimes(1);
    expect((mocks.finalize.mock.calls[0] as unknown[])[0]).toMatchObject({
      outcome: 'failed',
      actualCostMicrousd: 0,
    });
  });

  it('does not reserve at all for an invalid request', async () => {
    const response = await POST(post({ input: '' }));

    expect(response.status).toBe(400);
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('rejects a request with no Idempotency-Key', async () => {
    const response = await POST(post({ input: 'hello' }, {}));

    expect(response.status).toBe(400);
    expect(providerCalls()).toEqual([]);
  });
});

describe('POST /api/llm/v1/embeddings, provider result integrity', () => {
  it('fails when the provider returns fewer vectors than inputs', async () => {
    googleReturns([[0.1]]);

    const response = await POST(post({ input: ['a', 'b'] }));

    expect(response.status).toBe(503);
    expect((mocks.finalize.mock.calls[0] as unknown[])[0]).toMatchObject({ outcome: 'failed' });
  });

  it('fails when any vector is empty', async () => {
    googleReturns([[0.1], []]);

    expect((await POST(post({ input: ['a', 'b'] }))).status).toBe(503);
  });

  it('charges nothing on a deployment with no provider key', async () => {
    delete process.env['GOOGLE_API_KEY'];

    const response = await POST(post({ input: 'hello' }));

    expect(response.status).toBe(503);
    expect(mocks.finalize).toHaveBeenCalledTimes(1);
    expect((mocks.finalize.mock.calls[0] as unknown[])[0]).toMatchObject({
      outcome: 'failed',
      actualCostMicrousd: 0,
    });
  });
});

describe('POST /api/llm/v1/embeddings, model selection', () => {
  it('rejects a chat model and names the valid ids', async () => {
    const response = await POST(post({ input: 'hello', model: CHAT_MODEL }));

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error?: { message?: string } };
    expect(String(body.error?.message)).toMatch(/gemini-embedding/);
  });
});
