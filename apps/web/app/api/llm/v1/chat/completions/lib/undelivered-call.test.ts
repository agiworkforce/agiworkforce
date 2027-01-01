import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamChunk } from '@agiworkforce/types';

type RequestServiceModule = typeof import('@/lib/services/managed-usage-request-service');
type FreeTrialModule = typeof import('@/lib/services/free-trial-service');
type CalculatorModule = typeof import('@/lib/services/llm-cost-calculator');
type LoggerModule = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
const mocks = vi.hoisted(() => ({
  finalize: vi.fn(async (_input: Record<string, unknown>) => ({})),
  settleFree: vi.fn(async (_input: Record<string, unknown>) => null),
  price: vi.fn(
    (_provider: string, _model: string, usage: { totalTokens: number }) => usage.totalTokens,
  ),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<RequestServiceModule>()),
  finalizeManagedUsageRequest: mocks.finalize,
}));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialModule>()),
  settleFreeTrialRequest: mocks.settleFree,
}));
vi.mock('@/lib/services/llm-cost-calculator', async (importOriginal) => {
  const actual = await importOriginal<CalculatorModule>();
  return { ...actual, LLMCostCalculator: { calculateCostMicrousd: mocks.price } };
});

import { drainToLlmResponse } from './adapter-response';
import type { ProcessedRequest } from './request-processor';
import { settleUndeliveredCall, usageOfUngivenAnswer } from './undelivered-call';

const PROMPT_TOKENS = 700;
const paid = {
  requestId: 'req-undelivered-1',
  chatSurface: 'api',
  provider: 'anthropic',
  estimatedPromptTokens: PROMPT_TOKENS,
  chatRequest: { model: 'fixture-model', messages: [] },
  llmRequest: { model: 'fixture-model', messages: [], max_tokens: 1_000 },
  managedUsage: { userId: 'user-1', idempotencyKey: 'undelivered-1', leaseToken: 'lease-1' },
} as unknown as ProcessedRequest;
const free = {
  ...paid,
  managedUsage: undefined,
  freeTrial: { kind: 'free_trial', userId: 'user-1', requestId: 'r', reservedMicrousd: 50_000 },
} as unknown as ProcessedRequest;

/** How a whole answer that is read before it is sent ends when the call fails. */
async function failureOf(chunks: StreamChunk[], thrown?: Error): Promise<unknown> {
  async function* stream(): AsyncIterable<StreamChunk> {
    yield* chunks;
    if (thrown) throw thrown;
  }
  return drainToLlmResponse(stream(), 'fixture-model', (chunk) => new Error(chunk.message)).then(
    () => {
      throw new Error('the call did not fail');
    },
    (error: unknown) => error,
  );
}

async function settle(
  error: unknown,
  { processed = paid, aborted = false }: { processed?: ProcessedRequest; aborted?: boolean } = {},
): Promise<boolean> {
  return settleUndeliveredCall({
    processed,
    userId: 'user-1',
    startedAt: Date.now(),
    signal: aborted ? AbortSignal.abort() : new AbortController().signal,
    errorClass: 'aborted',
    failure: { error },
  });
}

const leftBehind = () => Object.assign(new Error('The reader left'), { name: 'AbortError' });
const settled = () => mocks.finalize.mock.calls[0]?.[0];

describe('a call of which nothing reached the person', () => {
  beforeEach(() => vi.clearAllMocks());

  it('settles with the answer it had made when the caller left before the reply', async () => {
    const error = await failureOf(
      [{ type: 'text-delta', delta: 'A long and useful answer. '.repeat(40) }],
      leftBehind(),
    );
    expect(await settle(error, { aborted: true })).toBe(true);
    expect(settled()).toMatchObject({ outcome: 'failed', actualCostMicrousd: 0 });
    expect(settled()?.['absorbedProviderCostMicrousd']).toBeGreaterThan(PROMPT_TOKENS + 100);

    await settle(error, { processed: free, aborted: true });
    const [{ cost }] = mocks.settleFree.mock.calls[0] as [{ cost: { absorbedMicrousd: number } }];
    expect(cost.absorbedMicrousd).toBe(settled()?.['absorbedProviderCostMicrousd']);
  });

  it('settles with the counts the provider had reported', async () => {
    const error = await failureOf([
      { type: 'thinking-delta', delta: 'Let me see.' },
      { type: 'usage', inputTokens: 4_000, outputTokens: 600 },
      { type: 'error', message: 'the provider answered', code: '503', retryable: true },
    ]);
    await settle(error);
    expect(settled()).toMatchObject({ absorbedProviderCostMicrousd: 4_600, neverCharged: true });
  });

  it('counts the prompt of a call that was left before its first word', async () => {
    expect(await settle(leftBehind(), { aborted: true })).toBe(true);
    expect(settled()).toMatchObject({ absorbedProviderCostMicrousd: PROMPT_TOKENS });
    expect(settled()).not.toHaveProperty('neverCharged');
  });

  it('leaves a call the provider refused to be released', async () => {
    const refused = Object.assign(new Error('bad request'), { status: 400 });
    expect(await settle(refused)).toBe(false);
    expect(mocks.finalize).not.toHaveBeenCalled();
  });

  it('settles an answer that came whole and could not be given', async () => {
    async function* whole(): AsyncIterable<StreamChunk> {
      yield { type: 'text-delta', delta: 'An answer.' };
      yield { type: 'usage', inputTokens: 4_000, outputTokens: 600 };
      yield { type: 'stop', reason: 'end_turn' };
    }
    const answer = await drainToLlmResponse(whole(), 'fixture-model', () => new Error('unused'));
    await settleUndeliveredCall({
      processed: paid,
      userId: 'user-1',
      startedAt: Date.now(),
      signal: new AbortController().signal,
      errorClass: 'user_message_persistence_failed',
      failure: { used: usageOfUngivenAnswer(answer) },
    });
    expect(settled()).toMatchObject({
      outcome: 'failed',
      absorbedProviderCostMicrousd: 4_600,
      attempt: { outcome: 'failed', errorClass: 'user_message_persistence_failed' },
    });
  });
});
