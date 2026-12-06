import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  getProviderConfig,
  listCanonicalModels,
  resolveMaxOutputTokens,
  type ModelMetadata,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
}));

// A research turn is counted against the plan's runs in the key-value store,
// which these tests do not run; the count itself is tested on its own.
vi.mock('@/lib/server/deep-research-count', async (importOriginal) => ({
  ...(await importOriginal<DeepResearchCountModule>()),
  admitDeepResearchRun: async () => ({ release: async () => undefined }),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<LibServerRlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.scopedQuery },
    userId: 'user-max',
    organizationId: null,
  })),
}));

vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, enforceManagedContentSafetyPreference: mocks.enforceSafety };
});

vi.mock('./chat-attachment-hydration', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return { ...actual, hydrateChatAttachments: mocks.hydrate };
});

vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return { ...actual, loadManagedMemoryPolicy: mocks.loadPolicy };
});

vi.mock('@/lib/server/user-identity', async (importOriginal) => {
  const actual = await importOriginal<ScanModule3>();
  return { ...actual, buildCustomInstructionsPreamble: mocks.customInstructions };
});

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return { ...actual, reserveManagedUsageRequest: mocks.reserveManagedUsage };
});

import { CreditService } from '@/lib/services/credit-service';
import {
  appendWebSearchTool,
  preferFunctionWebSearch,
  processRequest,
  resolveWebFetchTools,
  reasoningOutputRoomFor,
  resolveTurnWebAllowance,
} from './request-processor';
import { URL_FETCH_MAX_CALLS_PER_TURN } from '@/lib/url-fetch/url-fetch-tool';
import { WEB_SEARCH_MAX_CALLS_PER_TURN } from '@/lib/web-search/web-search-tool';
import type { AuthGateSuccess } from './auth-gate';
type DeepResearchCountModule = typeof import('@/lib/server/deep-research-count');
type LibServerRlsDbModule = typeof import('@/lib/server/rls-db');

const alwaysReasoningModel: ModelMetadata = (() => {
  const model = listCanonicalModels().find(
    (candidate) =>
      getProviderConfig(candidate.provider)?.outputLimitIncludesReasoning === true &&
      candidate.provider === 'openai' &&
      candidate.reasoning?.canDisableThinking === false &&
      (candidate.reasoning.supportedEfforts ?? []).includes('xhigh') &&
      candidate.maxOutputTokens === 128_000 &&
      candidate.tierPolicy?.minTier !== 'max',
  );
  if (!model) throw new Error('the catalogue carries no OpenAI model that always reasons');
  return model;
})();

const maxSubscription = {
  id: 'sub-max',
  user_id: 'user-max',
  plan_tier: 'max',
  status: 'active' as const,
  current_period_start: new Date('2026-11-01T00:00:00Z'),
  current_period_end: new Date('2026-12-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-max',
  stripe_price_id: 'stripe-price-max',
};

function chatRequest(
  key: string,
  options: { effort?: string; maxTokens?: number; message?: string } = {},
): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model: alwaysReasoningModel.id,
      messages: [{ role: 'user', content: options.message ?? 'Compare three vector databases.' }],
      stream: true,
      ...(options.effort ? { effort: options.effort } : {}),
      ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
    }),
  });
}

function auth(): AuthGateSuccess {
  return {
    ok: true,
    userId: 'user-max',
    token: 'session-token',
    subscription: maxSubscription,
    boundSurface: 'web',
  };
}

function reservedMicrousd(): number {
  const call = mocks.reserveManagedUsage.mock.calls.at(-1)?.[0] as
    { estimatedCostMicrousd?: number } | undefined;
  if (typeof call?.estimatedCostMicrousd !== 'number') throw new Error('no reservation made');
  return call.estimatedCostMicrousd;
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostMicrousd }: { estimatedCostMicrousd: number }) => ({
      db: {},
      userId: 'user-max',
      idempotencyKey: 'reasoning-budget',
      requestHash: 'hash',
      leaseToken: 'lease',
      estimatedCostMicrousd,
    }),
  );
  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct-max',
    credits_allocated_cents: 100_000,
    credits_remaining_cents: 90_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

describe('processRequest effort as a ceiling', () => {
  const answer = resolveMaxOutputTokens(alwaysReasoningModel.id);

  it('sends low for a one-line yes-or-no question at the extra high stop, and sizes the cap on low', async () => {
    const result = await processRequest(
      chatRequest('effort-ceiling-short', {
        effort: 'xhigh',
        message: 'Is Python 3.14 out? Yes or no.',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.requestedEffort).toBe('xhigh');
    expect(result.llmRequest.effort).toBe('low');
    expect(result.maxTokens).toBe(answer + 4_096);
  });

  it.each([
    [
      'the JSON prompt',
      'Give me a JSON object describing three fictional employees with name, role and start date, then explain each field in one line.',
    ],
    [
      'the how-to prompt',
      'How do I set up a Python virtual environment on a Mac and install a package in it? Give numbered steps with the commands.',
    ],
  ])('sends high for %s at the extra high stop', async (_name, message) => {
    const result = await processRequest(
      chatRequest(`effort-ceiling-ordinary-${message.length}`, { effort: 'xhigh', message }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.requestedEffort).toBe('xhigh');
    expect(result.llmRequest.effort).toBe('high');
    expect(result.maxTokens).toBe(answer + 32_768);
  });

  it.each([
    ['a proof', 'Prove that the square root of 2 is irrational, step by step.'],
    [
      'a debugging prompt with code',
      'Why does this throw?\n```python\nitems = [1, 2]\nprint(items[2])\n```',
    ],
    [
      'a long prompt',
      `Summarise the following notes for me. ${'The meeting covered budgets and hiring. '.repeat(20)}`,
    ],
  ])('keeps extra high for %s', async (_name, message) => {
    const result = await processRequest(
      chatRequest(`effort-ceiling-hard-${message.length}`, { effort: 'xhigh', message }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.llmRequest.effort).toBe('xhigh');
  });

  it('keeps extra high on a research turn', async () => {
    const request = chatRequest('effort-ceiling-research', {
      effort: 'xhigh',
      message: 'Give me a JSON object describing three fictional employees.',
    });
    const body = (await request.json()) as Record<string, unknown>;
    const result = await processRequest(
      new NextRequest(request.url, {
        method: 'POST',
        headers: request.headers,
        body: JSON.stringify({ ...body, research: true }),
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.llmRequest.effort).toBe('xhigh');
  });

  it('leaves the max stop alone on an ordinary prompt', async () => {
    const result = await processRequest(
      chatRequest('effort-ceiling-max', {
        effort: 'max',
        message:
          'Give me a JSON object describing three fictional employees with name, role and start date, then explain each field in one line.',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.llmRequest.effort).toBe('max');
  });

  it('keeps the full picked effort for a proof', async () => {
    const result = await processRequest(
      chatRequest('effort-ceiling-proof', {
        effort: 'xhigh',
        message: 'Prove that there are infinitely many primes.',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.llmRequest.effort).toBe('xhigh');
    expect(result.maxTokens).toBe(answer + 49_152);
  });

  it('sends the picked effort on every turn when switched off', async () => {
    vi.stubEnv('AGI_EFFORT_AS_CEILING', '0');
    try {
      const result = await processRequest(
        chatRequest('effort-ceiling-off', {
          effort: 'xhigh',
          message: 'Is Python 3.14 out? Yes or no.',
        }),
        auth(),
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.llmRequest.effort).toBe('xhigh');
      expect(result.maxTokens).toBe(answer + 49_152);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('processRequest output cap for an explicit reasoning pick', () => {
  const answer = resolveMaxOutputTokens(alwaysReasoningModel.id);

  it('sends the answer ceiling plus the extra high reasoning room', async () => {
    const result = await processRequest(
      chatRequest('reasoning-xhigh-1', {
        effort: 'xhigh',
        message: 'Prove that there are infinitely many primes.',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.llmRequest.effort).toBe('xhigh');
    expect(result.maxTokens).toBe(answer + 49_152);
    expect(result.llmRequest.max_tokens).toBe(answer + 49_152);
    expect(result.reasoningRoomInOutputCap).toBe(true);
    expect(result.promptIds?.length).toBeGreaterThan(0);
  });

  it('sizes the up-front hold on the larger cap, so a deeper effort holds more', async () => {
    await processRequest(chatRequest('reasoning-hold-medium', { effort: 'medium' }), auth());
    const medium = reservedMicrousd();
    await processRequest(chatRequest('reasoning-hold-xhigh', { effort: 'xhigh' }), auth());
    const xhigh = reservedMicrousd();

    expect(xhigh).toBeGreaterThan(medium);
  });

  it('keeps the cap an API caller sent', async () => {
    const result = await processRequest(
      chatRequest('reasoning-caller-cap', { effort: 'xhigh', maxTokens: 777 }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.maxTokens).toBe(777);
    expect(result.reasoningRoomInOutputCap).toBeUndefined();
  });
});

describe('reasoningOutputRoomFor', () => {
  it('gives a Free, promotion or free-lane turn no reasoning room', () => {
    expect(
      reasoningOutputRoomFor({
        callerSetOutputCap: false,
        freeTurn: true,
        effort: 'xhigh',
        thinking: undefined,
      }),
    ).toBeNull();
  });

  it('carries the effort and thinking the request sends', () => {
    expect(
      reasoningOutputRoomFor({
        callerSetOutputCap: false,
        freeTurn: false,
        effort: 'high',
        thinking: { type: 'enabled', budget_tokens: 9_000 },
      }),
    ).toEqual({ effort: 'high', thinkingType: 'enabled', thinkingBudgetTokens: 9_000 });
  });
});

describe('resolveTurnWebAllowance', () => {
  const plain = {
    researchMode: false,
    agiWork: false,
    freeTurn: false,
    effort: 'medium',
    researchTask: false,
  };

  it("keeps today's allowance for an ordinary paid turn", () => {
    expect(resolveTurnWebAllowance(plain)).toEqual({
      nativeSearches: 3,
      functionSearches: WEB_SEARCH_MAX_CALLS_PER_TURN,
      pageFetches: URL_FETCH_MAX_CALLS_PER_TURN,
      hostedSearchContext: 'low',
      searchPath: 'function',
      resultsPerSearch: 2,
    });
  });

  it.each(['high', 'xhigh', 'max'])('reads about a dozen pages on a paid turn at %s', (effort) => {
    expect(resolveTurnWebAllowance({ ...plain, effort })).toEqual({
      nativeSearches: 8,
      functionSearches: 8,
      pageFetches: 12,
      hostedSearchContext: 'medium',
      searchPath: 'function',
      resultsPerSearch: 2,
    });
  });

  it('reads about a dozen pages when a paid turn asks for research at medium effort', () => {
    expect(resolveTurnWebAllowance({ ...plain, researchTask: true }).pageFetches).toBe(12);
  });

  it("keeps a Free or promotion turn on today's allowance whatever it asks", () => {
    expect(
      resolveTurnWebAllowance({ ...plain, freeTurn: true, effort: 'max', researchTask: true }),
    ).toEqual(resolveTurnWebAllowance(plain));
  });

  it('never lowers deep research below its own hosted-search budget', () => {
    expect(
      resolveTurnWebAllowance({ ...plain, researchMode: true, effort: 'xhigh' }).nativeSearches,
    ).toBe(20);
  });

  it('asks the OpenAI hosted search for the context size the turn allows', () => {
    expect(
      appendWebSearchTool('openai', [], { search: true }, { hostedSearchContext: 'low' }),
    ).toEqual([{ type: 'web_search', search_context_size: 'low' }]);
    expect(resolveTurnWebAllowance({ ...plain, researchMode: true }).hostedSearchContext).toBe(
      'high',
    );
  });

  it('keeps the function search unless the search path setting says otherwise', () => {
    vi.stubEnv('AGI_CHAT_SEARCH_PATH', 'hosted_for_research');
    try {
      expect(resolveTurnWebAllowance({ ...plain, effort: 'xhigh' }).searchPath).toBe('hosted');
      expect(resolveTurnWebAllowance(plain).searchPath).toBe('function');
      expect(
        resolveTurnWebAllowance({ ...plain, freeTurn: true, effort: 'xhigh' }).searchPath,
      ).toBe('function');
      vi.stubEnv('AGI_CHAT_SEARCH_PATH', 'hosted');
      expect(resolveTurnWebAllowance(plain).searchPath).toBe('hosted');
      vi.stubEnv('AGI_CHAT_SEARCH_PATH', 'unknown');
      expect(resolveTurnWebAllowance({ ...plain, effort: 'xhigh' }).searchPath).toBe('function');
    } finally {
      vi.unstubAllEnvs();
    }
    expect(
      preferFunctionWebSearch({
        researchMode: false,
        stream: true,
        backendConfigured: true,
        searchPath: 'hosted',
      }),
    ).toBe(false);
  });

  it('offers Anthropic server-side fetch on the model that had it switched off, capped by the allowance', () => {
    const anthropicWithoutForcedChoice = listCanonicalModels().find(
      (model) =>
        model.provider === 'anthropic' && model.providerCompatibility?.forcedToolChoice === false,
    );
    if (!anthropicWithoutForcedChoice) throw new Error('no such Anthropic model in the catalogue');
    expect(
      resolveWebFetchTools({
        providerLower: 'anthropic',
        model: anthropicWithoutForcedChoice.id,
        tools: [],
        toolsCapable: true,
        stream: true,
        pageFetches: 12,
      }),
    ).toEqual([
      { type: 'web_fetch_20260209', name: 'web_fetch', allowed_callers: ['direct'], max_uses: 12 },
    ]);
  });

  it('caps the Anthropic hosted search at the turn allowance', () => {
    const tools = appendWebSearchTool('anthropic', [], { search: true }, { nativeSearches: 8 });
    expect(tools).toEqual([expect.objectContaining({ name: 'web_search', max_uses: 8 })]);
  });
});

describe('processRequest web allowance', () => {
  it('asks one focused search for a single fact, even at extra high effort', async () => {
    const result = await processRequest(
      chatRequest('web-allowance-single-fact', {
        effort: 'xhigh',
        message:
          'What is the latest stable Python release and when was it released? Cite the source.',
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.webAllowance?.resultsPerSearch).toBe(2);
  });

  it('gives the comparison research prompt the deep allowance at medium effort', async () => {
    const result = await processRequest(
      chatRequest('web-allowance-research-medium', {
        effort: 'medium',
        message:
          "Research and compare the three most widely used open source vector databases as of today: check each project's latest release and license from its official source, then recommend one for a small team and explain the trade-offs.",
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.webAllowance?.pageFetches).toBe(12);
    expect(result.webAllowance?.functionSearches).toBe(8);
  });

  it('gives an extra high paid turn the deep allowance', async () => {
    const result = await processRequest(
      chatRequest('web-allowance-xhigh', { effort: 'xhigh' }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.webAllowance?.pageFetches).toBe(12);
  });
});
