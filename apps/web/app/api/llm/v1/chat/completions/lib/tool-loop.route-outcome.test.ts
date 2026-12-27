import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
type ScanModule0 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule1 = typeof import('@agiworkforce/model-registry');

const mockBuildToolLoopStream = vi.fn();
vi.mock('./tool-loop-anthropic', () => ({
  buildToolLoopStream: (...args: unknown[]) => mockBuildToolLoopStream(...args),
  buildServingRouteId: (provider: string, model: string) => `${provider}/${model}`,
}));

vi.mock('@/lib/e2b/runtime', () => ({
  getE2BExecutor: vi.fn(),
  pauseE2BSession: vi.fn(),
}));

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    coverManagedUsageStep: vi.fn(),
    ManagedUsageRequestError: class ManagedUsageRequestError extends Error {},
  };
});

const reportProviderAccountWorks = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/incident/provider-account', () => ({
  reportProviderAccountWorks,
  reportProviderAccountFault: vi.fn(),
}));

const mockRecordRouteOutcome = vi.fn(async (..._args: unknown[]) => undefined);
const mockRecordServedRouteAffinity = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock('@/lib/services/free-lane/runtime-state-service', () => ({
  recordShadowRouteOutcome: vi.fn(async () => undefined),
  getCredentialCooldownSnapshot: vi.fn(async () => ({})),
  providerOfRouteId: (routeId: string) => routeId.split('/')[0],
  recordRouteOutcome: (...args: unknown[]) => mockRecordRouteOutcome(...args),
  recordServedRouteAffinity: (...args: unknown[]) => mockRecordServedRouteAffinity(...args),
  routeAffinityTtlMs: () => 3_600_000,
  getRouteHealthSnapshot: vi.fn(async () => ({})),
  getServedRouteAffinity: vi.fn(async () => null),
  getFreeLaneRuntimeState: vi.fn(async () => ({})),
}));

vi.mock('@agiworkforce/model-registry', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return { ...actual, getRoutePricing: () => ({ cacheClass: 'gateway_prompt_cache' }) };
});

import { PROVIDER_FIRST_TOKEN_DEADLINE_MS } from '@/lib/deadline-policy';
import { runToolLoop, type ToolLoopFailoverPlan } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

function providerRejection(status: number, message: string): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

function textStream(text: string): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({
            choices: [{ index: 0, delta: { content: text }, finish_reason: 'stop' }],
          })}\n\n`,
        ),
      );
      controller.close();
    },
  });
}

function makeProcessed(conversationId?: string): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-route-outcome-1',
    chatRequest: { model: 'gemini-test', messages: [], stream: true } as never,
    conversationId,
    requestedModel: 'gemini-test',
    provider: 'openrouter',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 1000,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'gemini-test',
    resolvedTaskType: 'general' as never,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: 'gemini-test',
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 1000,
      stream: true,
    } as never,
  } as ProcessedRequest;
}

async function drain(generator: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let out = '';
  for await (const value of generator) out += decoder.decode(value);
  return out;
}

describe('runToolLoop, route outcome recording', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    mockRecordRouteOutcome.mockClear();
    mockRecordServedRouteAffinity.mockClear();
  });

  it('records a success outcome for the serving route', async () => {
    mockBuildToolLoopStream.mockResolvedValue(textStream('Hi.'));

    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto' }));

    expect(mockRecordRouteOutcome).toHaveBeenCalledWith(
      'openrouter/gemini-test',
      expect.objectContaining({ class: 'success', durationMs: expect.any(Number) }),
      expect.any(Number),
    );
  });

  it('says the account works, unless another credential on the same provider paid', async () => {
    mockBuildToolLoopStream.mockImplementation(async () => textStream('Hi.'));
    reportProviderAccountWorks.mockClear();

    const promoted = {
      ...makeProcessed(),
      freeTrial: { promotion: { isolated: true } },
    } as unknown as ProcessedRequest;
    await drain(runToolLoop(promoted, { approvalMode: 'auto' }));
    expect(reportProviderAccountWorks).not.toHaveBeenCalled();

    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto' }));
    expect(reportProviderAccountWorks).toHaveBeenCalledExactlyOnceWith('openrouter');
  });

  it('records affinity for the served route only when the turn has a conversation', async () => {
    mockBuildToolLoopStream.mockResolvedValue(textStream('Hi.'));

    await drain(runToolLoop(makeProcessed('conversation-9'), { approvalMode: 'auto' }));

    expect(mockRecordServedRouteAffinity).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationId: 'conversation-9',
        routeId: 'openrouter/gemini-test',
        ttlMs: 3_600_000,
      }),
    );
  });

  it('records no affinity for a turn with no conversation', async () => {
    mockBuildToolLoopStream.mockResolvedValue(textStream('Hi.'));

    await drain(runToolLoop(makeProcessed(undefined), { approvalMode: 'auto' }));

    expect(mockRecordServedRouteAffinity).not.toHaveBeenCalled();
  });

  it('maps a rate-limit rejection onto the rate_limit outcome class', async () => {
    mockBuildToolLoopStream.mockRejectedValue(providerRejection(429, 'slow down'));

    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto' }));

    expect(mockRecordRouteOutcome).toHaveBeenCalledWith(
      'openrouter/gemini-test',
      { class: 'rate_limit' },
      expect.any(Number),
    );
  });

  it('maps a 503 overload onto the server_error outcome class', async () => {
    mockBuildToolLoopStream.mockRejectedValue(providerRejection(503, 'overloaded'));

    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto' }));

    expect(mockRecordRouteOutcome).toHaveBeenCalledWith(
      'openrouter/gemini-test',
      { class: 'server_error' },
      expect.any(Number),
    );
  });

  it('records nothing when the workspace’s own zero-retention flag was refused (S-F78)', async () => {
    mockBuildToolLoopStream.mockRejectedValue(
      providerRejection(404, 'No endpoints found matching your data policy (ZDR violation)'),
    );
    const processed = { ...makeProcessed(), zeroDataRetentionOnly: true };

    await drain(runToolLoop(processed, { approvalMode: 'auto' }));

    expect(mockRecordRouteOutcome).not.toHaveBeenCalled();
  });

  it('still withdraws the route when the refusal is of a requirement every request carries', async () => {
    mockBuildToolLoopStream.mockRejectedValue(
      providerRejection(404, 'No endpoints found matching your data policy (ZDR violation)'),
    );

    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto' }));

    expect(mockRecordRouteOutcome).toHaveBeenCalledWith(
      'openrouter/gemini-test',
      { class: 'policy_excluded' },
      expect.any(Number),
    );
  });

  it('records nothing for a request-shaped failure that says nothing about the route', async () => {
    mockBuildToolLoopStream.mockRejectedValue(
      Object.assign(new Error('content_filter triggered'), { status: 400 }),
    );

    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto' }));

    expect(mockRecordRouteOutcome).not.toHaveBeenCalled();
  });

  describe('on the only route for the step', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    const runToTheEnd = async (failover: ToolLoopFailoverPlan) => {
      const startedAt = Date.now();
      let endedAt = startedAt;
      const pending = drain(runToolLoop(makeProcessed(), { approvalMode: 'auto', failover })).then(
        (output) => {
          endedAt = Date.now();
          return output;
        },
      );
      await vi.runAllTimersAsync();
      return { output: await pending, elapsedMs: endedAt - startedAt };
    };

    it('counts one busy step as one failure, however often it asked', async () => {
      mockBuildToolLoopStream.mockRejectedValue(providerRejection(529, 'busy'));
      const next = vi.fn((_error: unknown, _context?: { alreadyObserved?: boolean }) => null);

      await runToTheEnd({ next });

      expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(3);
      expect(mockRecordRouteOutcome).toHaveBeenCalledOnce();
      expect(next.mock.calls.map(([, context]) => context?.alreadyObserved)).toEqual([
        undefined,
        true,
        true,
      ]);
    });

    it('counts the repeat failover chose among its tries, so a busy route is asked three times', async () => {
      mockBuildToolLoopStream.mockRejectedValue(providerRejection(529, 'busy'));
      const processed = makeProcessed();
      const next = vi
        .fn<ToolLoopFailoverPlan['next']>(() => null)
        .mockReturnValueOnce({ provider: processed.provider, processed });

      await runToTheEnd({ next });

      expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(3);
    });

    it('refuses a named wait that would outlast its first-token limit', async () => {
      mockBuildToolLoopStream.mockRejectedValue(
        Object.assign(providerRejection(429, 'busy'), { retryAfterSeconds: 24 }),
      );

      const { elapsedMs } = await runToTheEnd({ next: () => null });

      expect(mockBuildToolLoopStream).toHaveBeenCalledOnce();
      expect(elapsedMs).toBeLessThan(1_000);
    });

    it('gives the repeat what is left of the first-token limit, not a fresh one', async () => {
      mockBuildToolLoopStream
        .mockRejectedValueOnce(
          Object.assign(providerRejection(429, 'busy'), { retryAfterSeconds: 15 }),
        )
        .mockImplementation(
          (...args: unknown[]) =>
            new Promise((_resolve, reject) => {
              const signal = args[5] as AbortSignal;
              signal.addEventListener('abort', () => reject(signal.reason));
            }),
        );

      const { elapsedMs } = await runToTheEnd({ next: () => null });

      expect(mockBuildToolLoopStream).toHaveBeenCalledTimes(2);
      expect(elapsedMs).toBeLessThanOrEqual(PROVIDER_FIRST_TOKEN_DEADLINE_MS);
    });
  });
});
