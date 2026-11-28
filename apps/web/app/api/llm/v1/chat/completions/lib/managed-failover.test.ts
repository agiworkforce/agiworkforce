import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  GATEWAY_BACKED_HARNESS_IDS,
  getDefaultAutoRoutingProfile,
  getModelMetadataById,
  getModelRegistryFacts,
  getRoutingSlotModel,
  listCanonicalModels,
  REGISTRY_HARNESS_IDS,
} from '@agiworkforce/types';

const ANTHROPIC_FAILOVER_MODEL = listCanonicalModels().find(
  (model) => model.provider === 'anthropic' && !!model.openRouterSlug,
)?.id;
const TRANSIENT_RETRY_MODEL = listCanonicalModels().find(
  (model) => model.transientSameRouteRetries === 1,
)?.id;
if (!ANTHROPIC_FAILOVER_MODEL) {
  throw new Error('Canonical Anthropic OpenRouter failover fixture is missing');
}
if (!TRANSIENT_RETRY_MODEL) {
  throw new Error('Canonical transient same-route retry fixture is missing');
}

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const mockCanAccessModel = vi.fn();
vi.mock('@/lib/model-tiers', () => ({
  canAccessModel: (...args: unknown[]) => mockCanAccessModel(...args),
}));

const mockResolveProviderFromModel = vi.fn();
vi.mock('@/lib/services/provider-adapter-service', () => ({
  resolveProviderFromModel: (...args: unknown[]) => mockResolveProviderFromModel(...args),
  listAvailableManagedProviderIds: () => new Set<string>(),
}));

vi.mock('./request-processor', () => ({
  appendWebSearchTool: vi.fn((provider: string, tools: unknown[] | undefined) =>
    provider === 'openai' ? [...(tools ?? []), { type: 'web_search' }] : tools,
  ),
  resolveRequestEffort: vi.fn(() => undefined),
  buildThinkingConfig: vi.fn(() => undefined),
  fastTierFor: vi.fn((provider: string, model: string) =>
    provider === 'anthropic' && model === 'fast-capable' ? { priceMultiplier: 2 } : null,
  ),
}));

import {
  createFailoverPlan,
  buildFailoverAttemptView,
  isNeverRotateCategory,
  FIRST_PROVIDER_STEP,
} from './managed-failover';
import { classifyError, EmptyProviderResponseError } from '@agiworkforce/provider-runtime';
import { CHAT_SYSTEM_PROMPT_ID } from '@/lib/prompts/chat-system-prompt';
import {
  buildCapabilityPreamble,
  retargetServingModel,
  servingModelFor,
} from './capability-preamble';
import type { ProcessedRequest } from './request-processor';

const FIRST_STEP = 1;

function httpError(status: number, message = `upstream ${status}`): Error {
  return Object.assign(new Error(message), { status });
}

function connectionError(): Error {
  return Object.assign(new Error('fetch failed: ECONNRESET'), { name: 'FetchError' });
}

function makeProcessed(overrides: Partial<ProcessedRequest> = {}): ProcessedRequest {
  return {
    requestId: 'req-1',
    managedUsage: {
      db: {},
      userId: 'user-1',
      idempotencyKey: 'req-1',
      requestHash: 'hash',
      leaseToken: 'lease-1',
      estimatedCostCents: 5,
    } as ProcessedRequest['managedUsage'],
    chatRequest: {
      model: 'primary-model',
      messages: [{ role: 'user', content: 'hi' }],
    } as unknown as ProcessedRequest['chatRequest'],
    conversationId: undefined,
    requestedModel: 'auto',
    provider: 'anthropic',
    estimatedCostCents: 5,
    estimatedPromptTokens: 10,
    maxTokens: 100,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'auto',
    fallbackModels: ['candidate-a', 'candidate-b'],
    subscriptionTier: 'pro',
    resolvedTaskType: 'simple_chat',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as ProcessedRequest['quotaFeature'],
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: { isIndic: false } as ProcessedRequest['indicResult'],
    llmRequest: {
      model: 'primary-model',
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 100,
    } as unknown as ProcessedRequest['llmRequest'],
    ...overrides,
  } as ProcessedRequest;
}

function makePlan(processed: ProcessedRequest, aborted = false) {
  const controller = new AbortController();
  if (aborted) controller.abort();
  return createFailoverPlan(processed, {
    signal: controller.signal,
    isProviderDispatchable: () => true,
  });
}

function makeTransientRetryProcessed(): ProcessedRequest {
  return makeProcessed({
    requestedModel: TRANSIENT_RETRY_MODEL,
    originalModel: TRANSIENT_RETRY_MODEL,
    provider: 'openrouter',
    subscriptionTier: 'free',
    fallbackModels: [],
    chatRequest: {
      model: TRANSIENT_RETRY_MODEL,
      messages: [{ role: 'user', content: 'hi' }],
    } as ProcessedRequest['chatRequest'],
    llmRequest: {
      model: TRANSIENT_RETRY_MODEL,
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 100,
    } as ProcessedRequest['llmRequest'],
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCanAccessModel.mockReturnValue(true);
  mockResolveProviderFromModel.mockImplementation((model: string) =>
    model === 'candidate-a' ? 'openai' : 'google',
  );
});

describe('Auto availability refusal for an admitted catalog model', () => {
  const primary = getRoutingSlotModel('workhorse_general');
  const fallback = listCanonicalModels().find(
    (model) => model.id !== primary && model.provider === 'openai' && model.capabilities.tools,
  );
  if (!fallback) throw new Error('Canonical tool-capable fallback fixture is missing');
  const fallbackModel = fallback.id;
  const missingModel = () => {
    const error = Object.assign(new Error('model not found: admitted catalog route'), {
      status: 404,
      code: 'model_not_found',
    });
    expect(classifyError(error).category).toBe('invalid_model');
    return error;
  };
  function admitted(requestedModel = 'auto', model = primary) {
    mockResolveProviderFromModel.mockReturnValue(fallback!.provider);
    return makeProcessed({
      requestedModel,
      provider: 'openrouter',
      fallbackModels: [fallbackModel],
      chatRequest: {
        model,
        messages: [{ role: 'user', content: 'Read this page.' }],
      } as ProcessedRequest['chatRequest'],
      llmRequest: {
        model,
        messages: [{ role: 'user', content: 'Read this page.' }],
      } as ProcessedRequest['llmRequest'],
    });
  }

  it.each(['auto', 'auto-economy'])(
    'continues %s on its admitted fallback when the selected catalog model is unavailable',
    (selection) => {
      const plan = makePlan(admitted(selection));
      expect(plan.next(missingModel(), { step: FIRST_PROVIDER_STEP })).toMatchObject({
        model: fallbackModel,
        processed: { requestedModel: selection, fallbackReason: 'managed_failover' },
      });
      expect(plan.next(missingModel(), { step: FIRST_PROVIDER_STEP })).toBeNull();
    },
  );

  it('preserves the completed client-browser transcript on fallback', () => {
    const processed = admitted();
    const toolMessages = [
      {
        role: 'assistant',
        content: '',
        tool_calls: [
          {
            id: 'read-1',
            type: 'function',
            function: { name: 'browser_read_page', arguments: '{}' },
          },
        ],
      },
      { role: 'tool', tool_call_id: 'read-1', content: 'Unique public page value R7F4.' },
    ];
    processed.llmRequest.messages.push(...(toolMessages as typeof processed.llmRequest.messages));
    processed.llmRequest.tools = [
      {
        type: 'function',
        function: {
          name: 'browser_read_page',
          description: 'Read the current page',
          parameters: { type: 'object', properties: {} },
        },
      },
    ];
    const attempt = makePlan(processed).next(missingModel(), { step: FIRST_PROVIDER_STEP });
    expect(attempt?.model).toBe(fallbackModel);
    expect(attempt?.processed.llmRequest.messages.slice(-2)).toEqual(toolMessages);
  });

  it('does not substitute for a named model or an unknown catalog model', () => {
    expect(
      makePlan(admitted(primary)).next(missingModel(), { step: FIRST_PROVIDER_STEP }),
    ).toBeNull();
    expect(
      makePlan(admitted('auto', 'not-in-catalog')).next(missingModel(), {
        step: FIRST_PROVIDER_STEP,
      }),
    ).toBeNull();
  });

  it('does not rotate after the first provider step or without a known step', () => {
    expect(makePlan(admitted()).next(missingModel(), { step: FIRST_PROVIDER_STEP + 1 })).toBeNull();
    expect(makePlan(admitted()).next(missingModel())).toBeNull();
  });

  it('rechecks candidate admission and respects cancellation', () => {
    const processed = admitted();
    mockCanAccessModel.mockReturnValue(false);
    expect(makePlan(processed).next(missingModel(), { step: FIRST_PROVIDER_STEP })).toBeNull();
    mockCanAccessModel.mockReturnValue(true);
    expect(
      makePlan(processed, true).next(missingModel(), { step: FIRST_PROVIDER_STEP }),
    ).toBeNull();
  });

  it('does not treat a safety refusal as model availability', () => {
    expect(
      makePlan(admitted()).next(httpError(400, 'content was blocked by safety'), {
        step: FIRST_PROVIDER_STEP,
      }),
    ).toBeNull();
  });
});

describe('configured transient same-route retry', () => {
  const safeFirstStep = { step: FIRST_PROVIDER_STEP, sameRouteRetrySafe: true };

  it('retries overload once without changing the explicitly chosen route', () => {
    const plan = makePlan(makeTransientRetryProcessed());
    const overload = httpError(529, '{"type":"overloaded_error"}');

    const attempt = plan.next(overload, safeFirstStep);
    expect(attempt).toMatchObject({
      model: TRANSIENT_RETRY_MODEL,
      provider: 'openrouter',
      processed: {
        requestedModel: TRANSIENT_RETRY_MODEL,
        usedFallback: false,
        retries: 1,
      },
    });
    expect(plan.next(overload, safeFirstStep)).toBeNull();
  });

  it('retries a connection reset once when the first attempt released no output', () => {
    const plan = makePlan(makeTransientRetryProcessed());

    expect(plan.next(connectionError(), safeFirstStep)).toMatchObject({
      model: TRANSIENT_RETRY_MODEL,
      provider: 'openrouter',
      processed: { retries: 1 },
    });
    expect(plan.next(connectionError(), safeFirstStep)).toBeNull();
  });

  it('retries one clean empty response but never an unsafe or later step', () => {
    const empty = new EmptyProviderResponseError('stop');
    expect(makePlan(makeTransientRetryProcessed()).next(empty)).toBeNull();
    expect(
      makePlan(makeTransientRetryProcessed()).next(empty, {
        step: FIRST_PROVIDER_STEP + 1,
        sameRouteRetrySafe: true,
      }),
    ).toBeNull();
    const plan = makePlan(makeTransientRetryProcessed());
    expect(plan.next(empty, safeFirstStep)?.provider).toBe('openrouter');
    expect(plan.next(empty, safeFirstStep)).toBeNull();
  });

  it('does not retry a provider wait, quota, refusal, or aborted request', () => {
    expect(
      makePlan(makeTransientRetryProcessed()).next(
        Object.assign(httpError(503, 'overloaded_error'), { retryAfterSeconds: 12 }),
        safeFirstStep,
      ),
    ).toBeNull();
    expect(
      makePlan(makeTransientRetryProcessed()).next(
        httpError(429, 'resource_exhausted: quota exceeded for this window'),
        safeFirstStep,
      ),
    ).toBeNull();
    expect(
      makePlan(makeTransientRetryProcessed()).next(
        httpError(400, 'content was blocked by safety'),
        safeFirstStep,
      ),
    ).toBeNull();
    expect(
      makePlan(makeTransientRetryProcessed(), true).next(
        httpError(529, 'overloaded_error'),
        safeFirstStep,
      ),
    ).toBeNull();
  });
});

describe('a fallback that cannot hold the fitted conversation (PC-F08)', () => {
  const narrow = listCanonicalModels()
    .map((model) => ({ id: model.id, window: getModelMetadataById(model.id)?.contextWindow ?? 0 }))
    .filter((model) => model.window > 0)
    .sort((left, right) => left.window - right.window)[0];
  if (!narrow) throw new Error('Canonical model with a context window is missing');

  const fittedFor = (content: string) =>
    makeProcessed({
      fallbackModels: [narrow.id, 'candidate-b'],
      llmRequest: {
        model: 'primary-model',
        messages: [{ role: 'user', content }],
        max_tokens: 100,
      } as unknown as ProcessedRequest['llmRequest'],
    });

  beforeEach(() => {
    mockResolveProviderFromModel.mockImplementation((model: string) =>
      model === narrow.id ? 'openai' : 'google',
    );
  });

  it('is skipped rather than sent more than its window holds', () => {
    const plan = makePlan(fittedFor('word '.repeat(narrow.window * 2)));

    expect(plan.next(httpError(503))?.model).toBe('candidate-b');
  });

  it('is still tried when the fitted conversation fits it', () => {
    const plan = makePlan(fittedFor('a short question'));

    expect(plan.next(httpError(503))?.model).toBe(narrow.id);
  });
});

describe('rotation eligibility (gateway parity)', () => {
  it.each([
    ['connection (ECONNRESET)', connectionError()],
    ['server_error (503)', httpError(503)],
    ['server_error (500)', httpError(500)],
    ['server_overload (529)', httpError(529, '{"type":"overloaded_error"}')],
    ['rate limit (429)', httpError(429, 'rate limit exceeded')],
    [
      'quota exhausted (429, spent window)',
      httpError(429, 'resource_exhausted: quota exceeded for this window'),
    ],
    [
      // Rotating at all is the narrow `isBillingRotationAllowed` exception: an
      // Auto request the user never aimed at the unfunded route may cross once.
      'billing exhausted (429 insufficient_quota)',
      httpError(429, 'insufficient_quota: exceeded your current quota'),
    ],
    [
      'spending cap (429, no other quota marker)',
      httpError(429, 'You have hit your spending cap for this project'),
    ],
    ['api_timeout', Object.assign(new Error('request timeout'), {})],
    ['credential failure (401)', httpError(401, 'authentication error (401)')],
    ['forbidden (403)', httpError(403, 'permission denied')],
    ['revoked oauth token', new Error('This oauth token has been revoked')],
    ['disabled organization', httpError(403, 'Your organization has been disabled')],
    ['empty provider response', new EmptyProviderResponseError('length')],
  ])('rotates on %s', (_label, error) => {
    const attempt = makePlan(makeProcessed()).next(error);
    expect(attempt).not.toBeNull();
    expect(attempt!.model).toBe('candidate-a');
  });

  it('never rotates a content-blocked finish: a refusal must never be shopped around providers', () => {
    expect(isNeverRotateCategory('content_blocked')).toBe(true);
  });

  it('rotates an Auto request exactly once on an exhausted credit balance, then stops', () => {
    // The narrow D-14 exception. Unbounded rotation is what the original rule
    // forbade: an account that had merely run out of money would walk the whole
    // paid ladder spending on every provider in it. One hop is different, the
    // user never named the unfunded route and the turn's spend is already
    // capped by the reservation taken before the first attempt, so the goal
    // completes instead of failing on a problem the user cannot act on.
    const plan = makePlan(makeProcessed());
    const unfunded = new Error('Your credit balance is too low');

    expect(plan.next(unfunded)?.model).toBe('candidate-a');
    expect(plan.next(unfunded)).toBeNull();
  });

  it('never rotates a pinned model on an exhausted credit balance, even with a plan to walk', () => {
    // `fallbackModels` is deliberately populated: the resolver empties it for an
    // explicit selection, so an empty plan would prove nothing about the rule.
    const processed = makeProcessed({ requestedModel: 'primary-model' });
    expect(makePlan(processed).next(new Error('Your credit balance is too low'))).toBeNull();
  });

  it('never rotates a refusal for an Auto request: the billing exception is not a general one', () => {
    const plan = makePlan(makeProcessed());
    expect(
      plan.next(Object.assign(new Error('content was blocked by safety'), { status: 400 })),
    ).toBeNull();
  });

  it('skips the rejected provider’s own remaining routes rather than replaying the same key', () => {
    mockResolveProviderFromModel.mockImplementation((model: string) =>
      model === 'candidate-a' ? 'anthropic' : 'google',
    );

    const attempt = makePlan(makeProcessed()).next(httpError(401, 'authentication error (401)'));

    expect(attempt?.model).toBe('candidate-b');
    expect(attempt?.provider).toBe('google');
  });

  it('does not rotate when every remaining route is on the rejected provider', () => {
    mockResolveProviderFromModel.mockReturnValue('anthropic');
    expect(makePlan(makeProcessed()).next(httpError(401, 'authentication error (401)'))).toBeNull();
  });

  it('condemns only the provider that was rejected, not one that merely 503d', () => {
    mockResolveProviderFromModel.mockReturnValue('openai');
    const plan = makePlan(makeProcessed());
    expect(plan.next(httpError(503))?.model).toBe('candidate-a');
    expect(plan.next(httpError(503))?.model).toBe('candidate-b');
  });

  it.each([
    ['client error (400)', httpError(400, 'bad request')],
    ['context overflow', new Error('prompt is too long: 250000 tokens')],
    ['invalid model', new Error('model not found: nope')],
    ['unknown (no status)', new Error('Anthropic API error (503): mapped without status')],
  ])('never rotates on %s', (_label, error) => {
    expect(makePlan(makeProcessed()).next(error)).toBeNull();
  });

  it('never rotates after a client abort, even on an availability failure', () => {
    expect(makePlan(makeProcessed(), true).next(httpError(503))).toBeNull();
  });

  it('never rotates an explicit selection: the resolver emits an empty plan (structural, not a conditional)', () => {
    const processed = makeProcessed({ fallbackModels: [] });
    expect(makePlan(processed).next(httpError(503))).toBeNull();
  });

  it('leaves an explicit selection on a quota-exhausted answer for its own normalized error', () => {
    const processed = makeProcessed({ fallbackModels: [] });
    const attempt = makePlan(processed).next(
      httpError(429, 'resource_exhausted: quota exceeded for this window'),
    );
    expect(attempt).toBeNull();
  });

  it('walks the whole auto ladder once on quota exhaustion, then stops', () => {
    const plan = makePlan(makeProcessed());
    const quotaExhausted = () =>
      httpError(429, 'resource_exhausted: quota exceeded for this window');
    expect(plan.next(quotaExhausted())?.model).toBe('candidate-a');
    expect(plan.next(quotaExhausted())?.model).toBe('candidate-b');
    expect(plan.next(quotaExhausted())).toBeNull();
  });

  it('stops after one crossing when the account is unfunded, rather than walking the ladder', () => {
    // `insufficient_quota` reads like a spent window and is not one: OpenAI
    // sends it when the account is out of credit. Walking the ladder on it is
    // exactly the unbounded shopping of an unfunded account that
    // `NEVER_ROTATE_CATEGORIES` exists to forbid; the single crossing that does
    // happen is the narrow `isBillingRotationAllowed` exception.
    const plan = makePlan(makeProcessed());
    const unfunded = () => httpError(429, 'insufficient_quota: exceeded your current quota');
    expect(plan.next(unfunded())?.model).toBe('candidate-a');
    expect(plan.next(unfunded())).toBeNull();
  });

  it('does not rotate a tool-bearing request across providers', () => {
    const processed = makeProcessed();
    (processed.llmRequest as { tools?: unknown[] }).tools = [{ name: 'web_search' }];
    expect(makePlan(processed).next(httpError(503))).toBeNull();
  });

  it('rotates an auto-routed request the provider refused, on the first step', () => {
    const attempt = makePlan(makeProcessed()).next(httpError(400, 'bad request'), {
      step: FIRST_STEP,
    });

    expect(attempt?.model).toBe('candidate-a');
  });

  it('leaves an explicitly selected model on the rejection the caller asked for', () => {
    const processed = makeProcessed({
      requestedModel: ANTHROPIC_FAILOVER_MODEL,
      originalModel: ANTHROPIC_FAILOVER_MODEL,
    });

    expect(
      makePlan(processed).next(httpError(400, 'bad request'), { step: FIRST_STEP }),
    ).toBeNull();
  });

  it('will not splice a second model into an answer a later step already started', () => {
    expect(
      makePlan(makeProcessed()).next(httpError(400, 'bad request'), { step: FIRST_STEP + 1 }),
    ).toBeNull();
  });

  it.each([
    ['not found (404)', httpError(404, 'no such route')],
    ['unprocessable (422)', httpError(422, 'unprocessable entity')],
  ])('does not extend the rejection rotation to %s', (_label, error) => {
    expect(makePlan(makeProcessed()).next(error, { step: FIRST_STEP })).toBeNull();
  });

  it.each([
    ['unauthorized (401)', httpError(401, 'authentication error (401)')],
    ['forbidden (403)', httpError(403, 'permission denied')],
  ])('leaves %s on provider condemnation, which the step context does not change', (_, error) => {
    const withContext = makePlan(makeProcessed()).next(error, { step: FIRST_STEP });
    const withoutContext = makePlan(makeProcessed()).next(error);

    expect(withContext?.model).toBe(withoutContext?.model);
    expect(withContext?.processed.fallbackReason).toBe('managed_failover');
  });

  it('rotates a tool-bearing request to a same-provider fallback', () => {
    mockResolveProviderFromModel.mockImplementation((model: string) =>
      model === 'candidate-a' ? 'openai' : 'anthropic',
    );
    const processed = makeProcessed();
    (processed.llmRequest as { tools?: unknown[] }).tools = [{ name: 'web_search' }];

    const attempt = makePlan(processed).next(httpError(429, 'rate limit exceeded'));

    expect(attempt?.model).toBe('candidate-b');
    expect(attempt?.provider).toBe('anthropic');
  });

  it('rotates a Google request whose only tool is native search across providers on a 429', () => {
    const processed = makeProcessed({ provider: 'google' });
    (processed.llmRequest as { tools?: unknown[] }).tools = [{ google_search: {} }];

    const attempt = makePlan(processed).next(httpError(429, 'rate limit exceeded'));

    expect(attempt?.model).toBe('candidate-a');
    expect(attempt?.provider).toBe('openai');
    // Google's search shape is rebuilt as OpenAI's, never sent to OpenAI as is.
    expect(attempt?.processed.llmRequest.tools).toEqual([{ type: 'web_search' }]);
  });

  it('spends at most one same-provider retry on a grounded request before giving up on that provider', () => {
    mockResolveProviderFromModel.mockImplementation(() => 'google');
    const processed = makeProcessed({ provider: 'google' });
    (processed.llmRequest as { tools?: unknown[] }).tools = [{ google_search: {} }];

    const plan = makePlan(processed);
    const first = plan.next(httpError(429, 'rate limit exceeded'));
    expect(first?.model).toBe('candidate-a');
    expect(first?.provider).toBe('google');

    expect(plan.next(httpError(429, 'rate limit exceeded'))).toBeNull();
  });

  it('still pins to the same provider when native search rides alongside a function tool', () => {
    const processed = makeProcessed({ provider: 'google' });
    (processed.llmRequest as { tools?: unknown[] }).tools = [
      { google_search: {} },
      { type: 'function', function: { name: 'get_weather', parameters: {} } },
    ];

    const attempt = makePlan(processed).next(httpError(429, 'rate limit exceeded'));

    expect(attempt?.model).toBe('candidate-b');
    expect(attempt?.provider).toBe('google');
  });

  /**
   * Observed live on 2026-09-08: an Auto turn whose route was refused outright
   * rotated through its whole fallback list and skipped every candidate on two
   * different providers, because a function tool was attached, and failed with
   * no answer while working routes were available.
   *
   * The pin exists for the tool-call ids a provider mints into the transcript.
   * At the first provider step it has minted none: both rotation paths in
   * `tool-loop.ts` only rotate when nothing reached the client, so the next
   * route gets the request Auto would have sent it had it been chosen first.
   */
  it('lets a function-tool request cross providers at the first step, before any tool call is minted', () => {
    mockResolveProviderFromModel.mockImplementation((model: string) =>
      model === 'candidate-a' ? 'anthropic' : 'google',
    );
    const processed = makeProcessed({ provider: 'openai' });
    (processed.llmRequest as { tools?: unknown[] }).tools = [
      { type: 'function', function: { name: 'get_weather', parameters: {} } },
    ];

    const attempt = makePlan(processed).next(httpError(503), { step: FIRST_PROVIDER_STEP });

    expect(attempt?.model).toBe('candidate-a');
    expect(attempt?.provider).toBe('anthropic');
  });

  it('pins a function-tool request from the second step onward', () => {
    mockResolveProviderFromModel.mockImplementation((model: string) =>
      model === 'candidate-a' ? 'anthropic' : 'openai',
    );
    const processed = makeProcessed({ provider: 'openai' });
    (processed.llmRequest as { tools?: unknown[] }).tools = [
      { type: 'function', function: { name: 'get_weather', parameters: {} } },
    ];

    const attempt = makePlan(processed).next(httpError(503), { step: FIRST_PROVIDER_STEP + 1 });

    expect(attempt?.model).toBe('candidate-b');
    expect(attempt?.provider).toBe('openai');
  });

  it('pins a function-tool request when the caller cannot say which step it is on', () => {
    mockResolveProviderFromModel.mockImplementation((model: string) =>
      model === 'candidate-a' ? 'anthropic' : 'openai',
    );
    const processed = makeProcessed({ provider: 'openai' });
    (processed.llmRequest as { tools?: unknown[] }).tools = [
      { type: 'function', function: { name: 'get_weather', parameters: {} } },
    ];

    const attempt = makePlan(processed).next(httpError(503));

    expect(attempt?.model).toBe('candidate-b');
    expect(attempt?.provider).toBe('openai');
  });

  it('does not let the first step cross providers for a reason the pin never covered', () => {
    // A safety refusal is in NEVER_ROTATE_CATEGORIES; narrowing the tool pin
    // must not reach past it.
    mockResolveProviderFromModel.mockImplementation(() => 'anthropic');
    const processed = makeProcessed({ provider: 'openai' });
    (processed.llmRequest as { tools?: unknown[] }).tools = [
      { type: 'function', function: { name: 'get_weather', parameters: {} } },
    ];

    const error = httpError(400, 'blocked by safety policy');
    (error as { category?: string }).category = 'safety';

    expect(makePlan(processed).next(error, { step: FIRST_PROVIDER_STEP })).toBeNull();
  });
});

describe('same-model route failover for an explicitly selected model', () => {
  const GATEWAY_HARNESS = GATEWAY_BACKED_HARNESS_IDS[0];
  const VENDOR_HARNESS = REGISTRY_HARNESS_IDS.find(
    (harnessId) => !GATEWAY_BACKED_HARNESS_IDS.includes(harnessId),
  );
  if (!GATEWAY_HARNESS || !VENDOR_HARNESS) {
    throw new Error('The registry declares no gateway-backed and vendor harness pair to test with');
  }

  function pinnedOnGateway(routes: ProcessedRequest['fallbackRoutes']): ProcessedRequest {
    return makeProcessed({
      requestedModel: 'primary-model',
      originalModel: 'primary-model',
      provider: 'cheaperinference',
      servingHarnessId: GATEWAY_HARNESS,
      fallbackModels: (routes ?? []).map((route) => route.modelKey),
      fallbackRoutes: routes,
    });
  }

  const sameModelRoute = (provider: string, harnessId: string) => ({
    modelKey: 'primary-model',
    provider,
    routeId: `${provider}/primary-model`,
    harnessId,
  });

  it('serves the next route of the same model when the gateway refuses the request', () => {
    const processed = pinnedOnGateway([sameModelRoute('google', VENDOR_HARNESS)]);

    const attempt = makePlan(processed).next(httpError(400, 'bad request'), {
      step: FIRST_PROVIDER_STEP,
    });

    expect(attempt?.provider).toBe('google');
    expect(attempt?.model).toBe('primary-model');
    expect(attempt?.processed.provider).toBe('google');
    expect(attempt?.processed.llmRequest.model).toBe('primary-model');
    expect(mockResolveProviderFromModel).not.toHaveBeenCalled();
  });

  it('keeps the turn on the model the user picked, whichever route serves it', () => {
    const processed = pinnedOnGateway([sameModelRoute('google', VENDOR_HARNESS)]);

    const attempt = makePlan(processed).next(httpError(503), { step: FIRST_PROVIDER_STEP });

    expect(attempt?.processed.chatRequest.model).toBe(processed.chatRequest.model);
  });

  it('leaves a pinned model on a 400 the vendor route itself refused', () => {
    const processed = makeProcessed({
      requestedModel: 'primary-model',
      originalModel: 'primary-model',
      provider: 'google',
      servingHarnessId: VENDOR_HARNESS,
      fallbackModels: ['primary-model'],
      fallbackRoutes: [sameModelRoute('vercel_gateway', VENDOR_HARNESS)],
    });

    expect(
      makePlan(processed).next(httpError(400, 'bad request'), { step: FIRST_PROVIDER_STEP }),
    ).toBeNull();
  });

  it('stops after the gateway hands the turn to a vendor route that refuses it too', () => {
    const processed = pinnedOnGateway([
      sameModelRoute('google', VENDOR_HARNESS),
      sameModelRoute('experientiallabs', VENDOR_HARNESS),
    ]);
    const plan = makePlan(processed);

    expect(plan.next(httpError(400, 'bad request'), { step: FIRST_PROVIDER_STEP })?.provider).toBe(
      'google',
    );
    expect(plan.next(httpError(400, 'bad request'), { step: FIRST_PROVIDER_STEP })).toBeNull();
  });

  it('never replays the route that just failed, however often the plan names it', () => {
    const processed = pinnedOnGateway([
      sameModelRoute('cheaperinference', GATEWAY_HARNESS),
      sameModelRoute('google', VENDOR_HARNESS),
    ]);

    const attempt = makePlan(processed).next(httpError(503), { step: FIRST_PROVIDER_STEP });

    expect(attempt?.provider).toBe('google');
  });

  it('still resolves the provider from the model when the plan carries no routes', () => {
    const attempt = makePlan(makeProcessed()).next(httpError(503));

    expect(attempt?.provider).toBe('openai');
    expect(mockResolveProviderFromModel).toHaveBeenCalledWith('candidate-a');
  });
});

describe('per-attempt admission re-check', () => {
  it('skips a candidate the tier ladder no longer admits and serves the next one', () => {
    mockCanAccessModel.mockImplementation((model: string) => model !== 'candidate-a');
    const attempt = makePlan(makeProcessed()).next(httpError(503));
    expect(attempt).not.toBeNull();
    expect(attempt!.model).toBe('candidate-b');
    expect(mockCanAccessModel).toHaveBeenCalledWith('candidate-a', 'pro');
    expect(mockCanAccessModel).toHaveBeenCalledWith('candidate-b', 'pro');
  });

  it('skips a candidate whose provider cannot be resolved or dispatched', () => {
    mockResolveProviderFromModel.mockImplementation((model: string) => {
      if (model === 'candidate-a') throw new Error('unknown model');
      return 'google';
    });
    const attempt = makePlan(makeProcessed()).next(httpError(503));
    expect(attempt!.model).toBe('candidate-b');
  });

  it('returns null when every candidate fails admission (original failure surfaces)', () => {
    mockCanAccessModel.mockReturnValue(false);
    expect(makePlan(makeProcessed()).next(httpError(503))).toBeNull();
  });

  it('is bounded by the plan: candidates are consumed once, never recycled', () => {
    const plan = makePlan(makeProcessed());
    expect(plan.next(httpError(503))!.model).toBe('candidate-a');
    expect(plan.next(httpError(503))!.model).toBe('candidate-b');
    expect(plan.next(httpError(503))).toBeNull();
  });
});

describe('attempt view (attribution + single reservation)', () => {
  it('swaps the serving model/provider, marks the managed-failover fallback, and carries the SAME reservation through', () => {
    const processed = makeProcessed();
    const view = buildFailoverAttemptView(processed, 'candidate-a', 'openai');

    expect(view.chatRequest.model).toBe('candidate-a');
    expect(view.llmRequest.model).toBe('candidate-a');
    expect(view.provider).toBe('openai');
    expect(view.usedFallback).toBe(true);
    expect(view.fallbackReason).toBe('managed_failover');
    expect(view.managedUsage).toBe(processed.managedUsage);
    expect(view.requestId).toBe(processed.requestId);
    expect(processed.chatRequest.model).toBe('primary-model');
    expect(processed.usedFallback).toBe(false);
  });

  it('keeps fast mode only when the failover model offers it on the first-party route', () => {
    const processed = makeProcessed();
    const fast = { ...processed, llmRequest: { ...processed.llmRequest, speed: 'fast' as const } };

    expect(buildFailoverAttemptView(fast, 'fast-capable', 'anthropic').llmRequest.speed).toBe(
      'fast',
    );
    expect(buildFailoverAttemptView(fast, 'fast-capable', 'openrouter').llmRequest.speed).toBe(
      undefined,
    );
    expect(buildFailoverAttemptView(fast, 'candidate-a', 'anthropic').llmRequest.speed).toBe(
      undefined,
    );
    expect(buildFailoverAttemptView(processed, 'fast-capable', 'anthropic').llmRequest.speed).toBe(
      undefined,
    );
  });

  it('names the model the rotation landed on, not the one that failed', () => {
    const [failed, rescuer] = listCanonicalModels().filter(
      (model) => getModelRegistryFacts(model.id)?.isRouter !== true,
    );
    if (!failed || !rescuer) throw new Error('the catalog holds fewer than two concrete models');
    const selection = { kind: 'picked' as const, modelId: getDefaultAutoRoutingProfile().id };
    const preamble = String(
      buildCapabilityPreamble({
        tools: [],
        surface: 'web',
        promptSelection: { variants: { [CHAT_SYSTEM_PROMPT_ID]: 8 } },
        servingModel: servingModelFor(failed.id, selection),
      }),
    );
    const processed = makeProcessed({
      modelSelection: selection,
      chatRequest: {
        model: failed.id,
        messages: [{ role: 'user', content: 'Which model are you?' }],
      } as unknown as ProcessedRequest['chatRequest'],
      llmRequest: {
        model: failed.id,
        messages: [
          { role: 'system', content: preamble },
          { role: 'user', content: 'Which model are you?' },
        ],
        max_tokens: 100,
      } as unknown as ProcessedRequest['llmRequest'],
    });

    const system = String(
      buildFailoverAttemptView(processed, rescuer.id, 'openai').llmRequest.messages[0]?.content,
    );

    expect(system).toContain(`This turn runs on ${rescuer.name}`);
    expect(system).toContain(`say ${rescuer.name} by`);
    expect(system).not.toContain(`This turn runs on ${failed.name}`);
    expect(processed.llmRequest.messages[0]?.content).toBe(preamble);
  });

  it('stops naming the failed model when the rotation lands on one the catalog cannot name', () => {
    const [failed] = listCanonicalModels().filter(
      (model) => getModelRegistryFacts(model.id)?.isRouter !== true,
    );
    if (!failed) throw new Error('the catalog holds no concrete model');
    const selection = { kind: 'picked' as const, modelId: failed.id };
    const preamble = String(
      buildCapabilityPreamble({
        tools: [],
        surface: 'web',
        promptSelection: { variants: { [CHAT_SYSTEM_PROMPT_ID]: 8 } },
        servingModel: servingModelFor(failed.id, selection),
      }),
    );
    const processed = makeProcessed({
      modelSelection: selection,
      chatRequest: {
        model: failed.id,
        messages: [{ role: 'user', content: 'Which model are you?' }],
      } as unknown as ProcessedRequest['chatRequest'],
      llmRequest: {
        model: failed.id,
        messages: [{ role: 'system', content: preamble }],
        max_tokens: 100,
      } as unknown as ProcessedRequest['llmRequest'],
    });

    const system = String(
      buildFailoverAttemptView(processed, 'model-outside-the-catalog', 'openai').llmRequest
        .messages[0]?.content,
    );

    expect(system).not.toContain(`This turn runs on ${failed.name}`);
    expect(system).not.toContain(`say ${failed.name} by`);
    expect(system).toContain('Which model serves this turn is not stated here.');
  });

  it('writes a replacement model name literally, whatever characters it holds', () => {
    const preamble = String(
      buildCapabilityPreamble({
        tools: [],
        surface: 'web',
        promptSelection: { variants: { [CHAT_SYSTEM_PROMPT_ID]: 8 } },
        servingModel: { kind: 'unattributed', name: 'First Free Model' },
      }),
    );

    const [message] = retargetServingModel(
      [{ role: 'system', content: preamble }],
      { kind: 'unattributed', name: 'First Free Model' },
      { kind: 'unattributed', name: "Second $& Model $'" },
    );

    expect(String(message?.content)).toContain("This turn runs on Second $& Model $'.");
    expect(String(message?.content)).not.toContain('First Free Model');
  });

  it('counts each rotation as one retry and leaves the un-rotated request unknown', () => {
    const processed = makeProcessed();
    expect(processed.retries).toBeUndefined();

    const first = buildFailoverAttemptView(processed, 'candidate-a', 'openai');
    expect(first.retries).toBe(1);

    const second = buildFailoverAttemptView(first, 'candidate-b', 'openai');
    expect(second.retries).toBe(2);

    expect(processed.retries).toBeUndefined();
    expect(first.retries).toBe(1);
  });

  it('increments retries across successive plan rotations (production call shape)', () => {
    const plan = makePlan(makeProcessed());

    const first = plan.next(httpError(503));
    expect(first).not.toBeNull();
    expect(first!.processed.retries).toBe(1);

    const second = plan.next(httpError(503));
    expect(second).not.toBeNull();
    expect(second!.model).not.toBe(first!.model);
    expect(second!.processed.retries).toBe(2);
  });
});

describe('OpenRouter route failover', () => {
  const savedKey = process.env['OPENROUTER_API_KEY'];

  beforeEach(() => {
    process.env['OPENROUTER_API_KEY'] = 'sk-or-test';
  });

  afterEach(() => {
    if (savedKey === undefined) delete process.env['OPENROUTER_API_KEY'];
    else process.env['OPENROUTER_API_KEY'] = savedKey;
  });

  function anthropicRequest(overrides: Partial<ProcessedRequest> = {}): ProcessedRequest {
    return makeProcessed({
      provider: 'anthropic',
      chatRequest: {
        model: ANTHROPIC_FAILOVER_MODEL,
        messages: [{ role: 'user', content: 'hi' }],
      } as unknown as ProcessedRequest['chatRequest'],
      llmRequest: {
        model: ANTHROPIC_FAILOVER_MODEL,
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 100,
      } as unknown as ProcessedRequest['llmRequest'],
      ...overrides,
    });
  }

  it('retries the same model on OpenRouter instead of switching model', () => {
    const attempt = makePlan(anthropicRequest()).next(httpError(503));
    expect(attempt).not.toBeNull();
    expect(attempt!.provider).toBe('openrouter');
    expect(attempt!.model).toBe(ANTHROPIC_FAILOVER_MODEL);
    expect(attempt!.processed.fallbackReason).toBe('openrouter_route_failover');
  });

  it('works for an explicit selection, which model rotation cannot serve', () => {
    const attempt = makePlan(anthropicRequest({ fallbackModels: [] })).next(httpError(503));
    expect(attempt?.provider).toBe('openrouter');
    expect(attempt?.model).toBe(ANTHROPIC_FAILOVER_MODEL);
  });

  it('is attempted at most once, then falls through to model rotation', () => {
    const plan = makePlan(anthropicRequest());
    expect(plan.next(httpError(503))?.provider).toBe('openrouter');
    const second = plan.next(httpError(503));
    expect(second?.provider).not.toBe('openrouter');
    expect(second?.model).toBe('candidate-a');
  });

  it('does not fire without an OpenRouter key', () => {
    delete process.env['OPENROUTER_API_KEY'];
    const attempt = makePlan(anthropicRequest({ fallbackModels: [] })).next(httpError(503));
    expect(attempt).toBeNull();
  });

  it('fires on a credential failure: OpenRouter carries its own key for the same model', () => {
    const attempt = makePlan(anthropicRequest()).next(httpError(401, 'authentication error'));
    expect(attempt?.provider).toBe('openrouter');
    expect(attempt?.model).toBe(ANTHROPIC_FAILOVER_MODEL);
  });

  it('does not fire after a client abort', () => {
    expect(makePlan(anthropicRequest(), true).next(httpError(503))).toBeNull();
  });

  it('does not fire for a model with no OpenRouter route', () => {
    const attempt = makePlan(makeProcessed()).next(httpError(503));
    expect(attempt?.provider).not.toBe('openrouter');
  });

  it('does not fire when the request carries provider-native tool payloads', () => {
    const withNativeTools = anthropicRequest({
      fallbackModels: [],
      llmRequest: {
        model: ANTHROPIC_FAILOVER_MODEL,
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 100,
        tools: [{ type: 'web_search_20260209', name: 'web_search' }],
      } as unknown as ProcessedRequest['llmRequest'],
    });
    expect(makePlan(withNativeTools).next(httpError(503))).toBeNull();
  });

  it('still fires when the request carries ordinary function tools', () => {
    const withFunctionTools = anthropicRequest({
      fallbackModels: [],
      llmRequest: {
        model: ANTHROPIC_FAILOVER_MODEL,
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 100,
        tools: [{ type: 'function', function: { name: 'get_weather', parameters: {} } }],
      } as unknown as ProcessedRequest['llmRequest'],
    });
    expect(makePlan(withFunctionTools).next(httpError(503))?.provider).toBe('openrouter');
  });
});

describe('shared breakers consulted before dispatch', () => {
  function planWithBreakers(
    options: Partial<Parameters<typeof createFailoverPlan>[1]> = {},
  ): ReturnType<typeof createFailoverPlan> {
    return createFailoverPlan(makeProcessed(), {
      signal: new AbortController().signal,
      isProviderDispatchable: () => true,
      ...options,
    });
  }

  it('skips a candidate whose route breaker is open', () => {
    const attempt = planWithBreakers({
      isCandidateBreakerOpen: ({ modelKey }) => modelKey === 'candidate-a',
    }).next(httpError(503));

    expect(attempt?.model).toBe('candidate-b');
  });

  it('refuses to rotate when every candidate route is parked', () => {
    const attempt = planWithBreakers({ isCandidateBreakerOpen: () => true }).next(httpError(503));

    expect(attempt).toBeNull();
  });

  it('skips a provider whose credential the shared breaker already holds open', () => {
    const attempt = planWithBreakers({ openCredentialProviders: ['openai'] }).next(httpError(503));

    expect(attempt?.model).toBe('candidate-b');
  });

  it('reports a credential rejection so it outlives the request', () => {
    const rejected: string[] = [];
    planWithBreakers({ onCredentialRejected: (provider) => rejected.push(provider) }).next(
      httpError(401, 'authentication error (401)'),
    );

    expect(rejected).toEqual(['anthropic']);
  });

  it('never reports an unfunded credential as a rejection', () => {
    const rejected: string[] = [];
    planWithBreakers({ onCredentialRejected: (provider) => rejected.push(provider) }).next(
      Object.assign(new Error('Your credit balance is too low to access the API'), { status: 400 }),
    );

    expect(rejected).toEqual([]);
  });

  it('skips a candidate whose credential is cooling down, a scope distinct from the route breaker', () => {
    const attempt = planWithBreakers({
      isCredentialCooling: ({ modelKey }) => modelKey === 'candidate-a',
    }).next(httpError(503));

    expect(attempt?.model).toBe('candidate-b');
  });

  it('refuses to rotate when every candidate credential is cooling down', () => {
    const attempt = planWithBreakers({ isCredentialCooling: () => true }).next(httpError(503));

    expect(attempt).toBeNull();
  });

  it('reports the provider scope for a 5xx/timeout class', () => {
    const observations: string[] = [];
    planWithBreakers({
      onResilienceObservation: ({ scope }) => observations.push(scope),
    }).next(httpError(503));

    expect(observations).toEqual(['provider']);
  });

  it('reports the credential scope for a 429', () => {
    const observations: string[] = [];
    planWithBreakers({
      onResilienceObservation: ({ scope }) => observations.push(scope),
    }).next(httpError(429));

    expect(observations).toEqual(['credential']);
  });

  it('reports the credential scope for a non-terminal auth rejection', () => {
    const observations: string[] = [];
    planWithBreakers({
      onResilienceObservation: ({ scope }) => observations.push(scope),
    }).next(httpError(401, 'authentication error (401)'));

    expect(observations).toEqual(['credential']);
  });

  it('reports the model scope for an invalid-model rejection', () => {
    const observations: string[] = [];
    planWithBreakers({
      onResilienceObservation: ({ scope }) => observations.push(scope),
    }).next(new Error('model not found: nope'));

    expect(observations).toEqual(['model']);
  });

  it('reports the credential scope for an unfunded account, so the operator learns of it', () => {
    const observations: { scope: string; category: string }[] = [];
    planWithBreakers({
      onResilienceObservation: ({ scope, category }) => observations.push({ scope, category }),
    }).next(
      Object.assign(new Error('Your credit balance is too low to access the API'), { status: 400 }),
    );

    expect(observations).toEqual([{ scope: 'credential', category: 'billing_exhausted' }]);
  });

  it('never reports a scope for a refusal: a policy stop is not a health signal', () => {
    const observations: string[] = [];
    planWithBreakers({
      onResilienceObservation: ({ scope }) => observations.push(scope),
    }).next(Object.assign(new Error('content was blocked by safety'), { status: 400 }));

    expect(observations).toEqual([]);
  });
});

describe('the AGI Work planning turn', () => {
  const PLANNING_STEP = FIRST_PROVIDER_STEP - 1;

  function agiWorkProcessed(): ProcessedRequest {
    const processed = makeProcessed();
    (processed.chatRequest as { work_mode?: string }).work_mode = 'agiwork';
    (processed.llmRequest as { tools?: unknown[] }).tools = [
      { type: 'function', function: { name: 'run_code', parameters: {} } },
    ];
    return processed;
  }

  it('rotates across providers, because nothing has been dispatched before it', () => {
    // The planning turn runs ahead of step one and offers no tools at all, so
    // no provider has minted a tool-call id the next route would have to own.
    // Reading it as a later step pinned it to its primary provider.
    const attempt = makePlan(agiWorkProcessed()).next(
      httpError(529, '{"type":"overloaded_error"}'),
      {
        step: PLANNING_STEP,
      },
    );

    expect(attempt?.model).toBe('candidate-a');
    expect(attempt?.provider).toBe('openai');
  });

  it('leaves the work step the ladder chat gets when it fails on its own provider', () => {
    // The regression: an inadmissible candidate is dropped from the plan, not
    // deferred, so a pinned planning turn spent both candidates on skips and
    // the work step that followed had nothing to rotate onto.
    const plan = makePlan(agiWorkProcessed());
    mockResolveProviderFromModel.mockImplementation(() => 'anthropic');

    expect(
      plan.next(httpError(400, 'planning prompt rejected'), { step: PLANNING_STEP })?.model,
    ).toBe('candidate-a');
    expect(
      plan.next(httpError(529, '{"type":"overloaded_error"}'), { step: FIRST_PROVIDER_STEP })
        ?.model,
    ).toBe('candidate-b');
  });

  it('still pins the provider once a tool call has been made', () => {
    const plan = makePlan(agiWorkProcessed());

    expect(plan.next(httpError(503), { step: FIRST_PROVIDER_STEP + 1 })).toBeNull();
  });
});
