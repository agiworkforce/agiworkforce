import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getRoutePricingForModel, modelRegistry } from '@agiworkforce/model-registry';
import { getRoutingSlotModel } from '@agiworkforce/types';

type AnthropicLoopModule = typeof import('./tool-loop-anthropic');
type FreeTrialModule = typeof import('@/lib/services/free-trial-service');

const mockBuildToolLoopStream = vi.fn();
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<AnthropicLoopModule>()),
  buildToolLoopStream: (...args: unknown[]) => mockBuildToolLoopStream(...args),
}));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialModule>()),
  freeTrialResetAt: async () => null,
}));

import { buildFailoverAttemptView, createFailoverPlan } from './managed-failover';
import type { ProcessedRequest } from './request-processor';
import { runToolLoop } from './tool-loop';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

const FREE_MODEL = getRoutingSlotModel('free_workhorse');
const FALLBACK_MODEL = getRoutingSlotModel('fast_anthropic');
const LOOKUP_TOOL = 'mcp__docs__lookup';

function sse(lines: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const line of lines) controller.enqueue(encoder.encode(line));
      controller.close();
    },
  });
}

const chunk = (delta: Record<string, unknown>, finishReason: string | null = null) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finishReason }] })}\n\n`;

function freeTurn(prompt: string, reservedMicrousd: number): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web',
    requestId: 'req-free-fallback',
    chatRequest: { model: FREE_MODEL, messages: [], stream: true } as never,
    requestedModel: FREE_MODEL,
    conversationId: undefined,
    freeAuto: true,
    subscriptionTier: 'free',
    provider: 'openai',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 1000,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: FREE_MODEL,
    resolvedTaskType: 'general' as never,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    freeTrial: {
      kind: 'free_trial',
      userId: 'user-free',
      requestId: 'req-free-fallback',
      reservedMicrousd,
    },
    llmRequest: {
      model: FREE_MODEL,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 1000,
      stream: true,
    },
  } as ProcessedRequest;
}

async function runAfterOutage(processed: ProcessedRequest) {
  mockBuildToolLoopStream
    .mockRejectedValueOnce(Object.assign(new Error('upstream unavailable'), { status: 500 }))
    .mockResolvedValueOnce(
      sse([
        chunk({
          tool_calls: [
            { index: 0, id: 'call_1', function: { name: LOOKUP_TOOL, arguments: '{"q":"x"}' } },
          ],
        }),
        chunk({}, 'tool_calls'),
      ]),
    )
    .mockResolvedValueOnce(sse([chunk({ content: 'Done.' }), chunk({}, 'stop')]));
  const next = vi.fn((_error: unknown, _context?: unknown) => ({
    model: FALLBACK_MODEL,
    provider: 'anthropic',
    processed: buildFailoverAttemptView(processed, FALLBACK_MODEL, 'anthropic'),
  }));
  let output = '';
  const decoder = new TextDecoder();
  for await (const value of runToolLoop(processed, {
    approvalMode: 'auto',
    userId: 'user-free',
    connectorExecutor: async () => ({ handled: true, content: 'found', isError: false }),
    mcpTools: [
      {
        qualifiedName: LOOKUP_TOOL,
        serverId: 'docs',
        toolName: 'lookup',
        description: 'Look something up',
        origin: 'connector',
        inputSchema: {},
      },
    ],
    failover: { next },
  })) {
    output += decoder.decode(value);
  }
  return { next, output };
}

const sentModels = () =>
  mockBuildToolLoopStream.mock.calls.map((call) => (call[2] as { model: string }).model);

describe('a Free tool turn answered by the plan fallback', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
  });

  it('measures the hold on the step that failed over, tools and spend included', async () => {
    const { next, output } = await runAfterOutage(freeTurn('Look this up.', 100_000));

    const context = next.mock.calls[0]![1] as {
      request: ProcessedRequest['llmRequest'];
      spentMicrousd: number;
    };
    expect(context.request.tools).toHaveLength(1);
    expect(context.spentMicrousd).toBeGreaterThanOrEqual(0);
    expect(sentModels()).toEqual([FREE_MODEL, FALLBACK_MODEL, FALLBACK_MODEL]);
    expect(output).toContain('Done.');
  });

  it("fits every later step at the fallback's own price, never the first model's", async () => {
    // Past the fallback's price step, and inside a hold the plan's own model would still fit.
    const { output } = await runAfterOutage(freeTurn('word '.repeat(24_000), 55_000));

    expect(sentModels()).toEqual([FREE_MODEL, FALLBACK_MODEL]);
    expect(output).toContain('free_trial_token_budget_reached');
  });
});

describe('a Free Auto tool turn whose OpenAI replies come back empty', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
  });

  const planned = (modelKey: string, provider: string) => {
    const route = getRoutePricingForModel(modelKey).find((entry) =>
      entry.routeId.startsWith(`${provider}/`),
    );
    if (!route) throw new Error(`no ${provider} route serves ${modelKey}`);
    return {
      modelKey,
      provider,
      routeId: route.routeId,
      harnessId: modelRegistry.routes[route.routeId as keyof typeof modelRegistry.routes].harnessId,
    };
  };
  const gateway = planned(FREE_MODEL, 'open_router');
  const fallback = planned(FALLBACK_MODEL, 'anthropic');

  async function runWithEmptyOpenAi(finishReason: string, routes: (typeof fallback)[]) {
    mockBuildToolLoopStream.mockImplementation(async (provider: string) =>
      provider === 'anthropic'
        ? sse([chunk({ content: 'Done.' }), chunk({}, 'stop')])
        : sse([chunk({}, finishReason)]),
    );
    const processed: ProcessedRequest = {
      ...freeTurn('Say hello.', 100_000),
      fallbackRoutes: routes,
      routingPolicy: {
        noTrainingOnly: false,
        zeroDataRetentionOnly: false,
        organizationPolicy: null,
        residencyRegion: null,
        usOnly: false,
      },
    };
    const failover = createFailoverPlan(processed, {
      signal: new AbortController().signal,
      isProviderDispatchable: () => true,
    });
    let output = '';
    const decoder = new TextDecoder();
    for await (const value of runToolLoop(processed, {
      approvalMode: 'auto',
      userId: 'user-free',
      failover,
    })) {
      output += decoder.decode(value);
    }
    return output;
  }

  it.each([
    ['stop', 'the direct route', [fallback]],
    ['length', 'the direct route', [fallback]],
    ['stop', 'both of its routes', [gateway, fallback]],
    ['length', 'both of its routes', [gateway, fallback]],
  ])('answers from the fallback after empty %s replies on %s', async (finish, _on, routes) => {
    const output = await runWithEmptyOpenAi(finish, routes);

    // One retry on the direct route, one call for each planned route, then the answer.
    expect(sentModels()).toEqual([
      FREE_MODEL,
      FREE_MODEL,
      ...routes.map((route) => route.modelKey),
    ]);
    expect(output).toContain('Done.');
  });
});
