import { modelRegistry, providerKeepsInputsOutOfTraining } from '@agiworkforce/model-registry';
import { translateChatRequest } from '@agiworkforce/providers-anthropic';
import {
  getModelMetadataById,
  resolveModelFamilySlot,
  type ChatRequest,
  type StreamChunk,
} from '@agiworkforce/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const state = vi.hoisted(() => ({
  policy: {} as Record<string, unknown>,
  accounts: [] as unknown[],
  requests: [] as unknown[],
  stream: null as null | ((signal: AbortSignal) => AsyncIterable<unknown>),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/managed-cloud-routing/policy-source', async () => {
  const { inMemoryPolicySource } =
    await import('@/lib/server/managed-cloud-routing/__tests__/in-memory-policy-source');
  const current = () =>
    inMemoryPolicySource(
      state.policy as unknown as Parameters<typeof inMemoryPolicySource>[0],
    ) as unknown as Record<string, (...args: unknown[]) => unknown>;
  return {
    productionPolicySource: new Proxy(
      {},
      {
        get:
          (_target, key: string) =>
          (...args: unknown[]) => {
            if (key === 'usOnly') state.accounts.push(args[0]);
            return current()[key]!(...args);
          },
      },
    ),
  };
});

const buildServerProviderAdapter = vi.fn((_provider: string) => ({
  stream: (request: unknown, signal: AbortSignal) => {
    state.requests.push(request);
    return state.stream!(signal);
  },
}));
type AdapterModule = typeof import('@/lib/services/provider-adapter-service');
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<AdapterModule>()),
  buildServerProviderAdapter: (provider: string) => buildServerProviderAdapter(provider),
}));

const recordSettledProviderCost = vi.fn(async (_input: Record<string, unknown>) => {});
type LedgerModule = typeof import('@/lib/services/cogs-ledger-service');
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<LedgerModule>()),
  recordSettledProviderCost: (input: Record<string, unknown>) => recordSettledProviderCost(input),
}));

const logged = vi.hoisted(() => [] as unknown[]);
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => {
  const record = (...args: unknown[]) => void logged.push(args);
  return {
    ...(await importOriginal<LoggerModule>()),
    logger: { info: record, warn: record, error: record, debug: record },
  };
});

const { callPlatformModel, platformCallCeilingMicrousd, stableFamilySlot } =
  await import('../platform-model-call');
const { ANALYSIS_RESPONSE_SCHEMA, COMPARISON_RESPONSE_SCHEMA } = await import('../intake/analyst');
const { resolvePrompt } = await import('@/lib/prompts/prompt-registry');

const FAST = stableFamilySlot('anthropic', 'fast');
const STRONGER = stableFamilySlot('anthropic', 'balanced');
const ROUTE_PROVIDERS: ReadonlySet<string> = new Set(
  Object.values(modelRegistry.routes).map((route) => route.provider),
);
const MARKER = 'private-report-text-7f3a';

const call = (over: Record<string, unknown> = {}) =>
  callPlatformModel({
    family: FAST,
    promptId: 'improvement.candidate_comparison',
    input: { problem: { title: `The app closes ${MARKER}` }, candidates: [] },
    schemaName: 'candidate_comparison',
    responseSchema: COMPARISON_RESPONSE_SCHEMA,
    parse: z.object({ match_ref: z.string() }),
    maxOutputTokens: 100,
    timeoutMs: 5_000,
    signal: new AbortController().signal,
    userId: null,
    operation: 'improvement_candidate_comparison',
    sourceRef: 'improvement-comparison:r1:1',
    taskRef: 'improvement-report:r1',
    ...over,
  });

function replying(text: string, end?: StreamChunk) {
  return async function* (): AsyncIterable<StreamChunk> {
    yield { type: 'text-delta', delta: text.slice(0, 5) };
    yield { type: 'text-delta', delta: text.slice(5) };
    yield { type: 'usage', inputTokens: 1_000, outputTokens: 50 };
    yield end ?? ({ type: 'stop', reason: 'end_turn' } as StreamChunk);
  };
}

beforeEach(() => {
  state.policy = { availableProviderIds: ROUTE_PROVIDERS, deploymentRegion: 'us' };
  state.accounts.length = 0;
  state.requests.length = 0;
  state.stream = () => replying('{"match_ref":"none"}')();
  buildServerProviderAdapter.mockClear();
  recordSettledProviderCost.mockClear();
  logged.length = 0;
});

describe('callPlatformModel', () => {
  it.each([FAST, STRONGER])('returns the checked value and what it cost on %s', async (family) => {
    const modelKey = resolveModelFamilySlot(family);
    const result = await call({ family });

    expect(result).toEqual({
      status: 'ok',
      value: { match_ref: 'none' },
      costMicrousd: expect.any(Number),
      modelKey,
      promptStamp: 'improvement.candidate_comparison@1',
    });
    expect(result.costMicrousd).toBeGreaterThan(0);
    expect(buildServerProviderAdapter).toHaveBeenCalledExactlyOnceWith(
      String(getModelMetadataById(modelKey)?.provider),
    );
    expect(recordSettledProviderCost).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        userId: 'anonymous',
        organizationId: null,
        model: modelKey,
        providerEstimatedCostMicrousd: result.costMicrousd,
        sourceRef: 'improvement-comparison:r1:1',
        taskRef: 'improvement-report:r1',
        taskOutcome: 'delivered',
        billedCents: 0,
        promptIds: ['improvement.candidate_comparison@1'],
      }),
    );
  });

  it('sends one JSON object the real translation keeps structured and without thinking', async () => {
    for (const responseSchema of [ANALYSIS_RESPONSE_SCHEMA, COMPARISON_RESPONSE_SCHEMA]) {
      await call({ responseSchema });
      const request = state.requests.at(-1) as ChatRequest;
      expect(JSON.parse(String(request.messages[0]!.content))).toHaveProperty('problem');
      const translated = translateChatRequest(request) as unknown as Record<string, unknown>;
      expect(translated['output_config']).toMatchObject({ format: { type: 'json_schema' } });
      expect(translated['thinking']).toEqual({ type: 'disabled' });
      expect(translated['tools']).toBeUndefined();
    }
  });

  it('puts the founder’s instructions after the fixed prompt', async () => {
    await call({ extraInstructions: '  Group billing faults strictly.  ' });
    const { system } = state.requests.at(-1) as ChatRequest;
    const fixed = resolvePrompt('improvement.candidate_comparison').text;
    expect(String(system).startsWith(fixed)).toBe(true);
    expect(String(system).endsWith('Group billing faults strictly.')).toBe(true);
    await call({ extraInstructions: '   ' });
    expect((state.requests.at(-1) as ChatRequest).system).toBe(fixed);
  });

  it('reads the rules of the person who wrote it, and tells the provider nothing of them', async () => {
    await call({ userId: 'user_who_reported' });
    expect(state.accounts).toEqual([
      { db: null, userId: 'user_who_reported', organizationId: null },
    ]);
    expect(JSON.stringify(state.requests)).not.toContain('user_who_reported');
    expect(JSON.stringify(recordSettledProviderCost.mock.calls)).not.toContain('user_who_reported');
  });

  it('makes no call when no admitted provider can serve it', async () => {
    for (const policy of [
      { availableProviderIds: new Set(['nobody']) },
      { switchedOff: 'unverifiable' },
      { switchedOff: { modelKeys: [resolveModelFamilySlot(FAST)] } },
      {
        // Only providers that may train on what they are sent.
        availableProviderIds: new Set(
          [...ROUTE_PROVIDERS].filter((id) => !providerKeepsInputsOutOfTraining(id)),
        ),
      },
    ]) {
      state.policy = { availableProviderIds: ROUTE_PROVIDERS, deploymentRegion: 'us', ...policy };
      expect(await call()).toMatchObject({
        status: 'refused',
        reason: 'no_route',
        costMicrousd: 0,
      });
    }
    expect(buildServerProviderAdapter).not.toHaveBeenCalled();
    expect(recordSettledProviderCost).not.toHaveBeenCalled();
  });

  it.each([
    ['text', 'The match is AGI-1', 'invalid_output'],
    ['another shape', '{"match":"AGI-1"}', 'invalid_output'],
    ['nothing', '', 'invalid_output'],
    ['a runaway reply', `{"match_ref":"${'a'.repeat(2_000)}"}`, 'invalid_output'],
  ])('refuses %s', async (_name, reply, reason) => {
    state.stream = () => replying(reply)();
    expect(await call()).toMatchObject({ status: 'refused', reason });
  });

  it('records what a call that failed after it was charged had cost', async () => {
    state.stream = () =>
      replying('{"match_ref":"none"}', {
        type: 'error',
        error: { message: MARKER },
      } as unknown as StreamChunk)();
    const result = await call();
    expect(result).toMatchObject({ status: 'refused', reason: 'provider_error' });
    expect(result.costMicrousd).toBeGreaterThan(0);
    expect(recordSettledProviderCost).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ taskOutcome: 'undelivered' }),
    );
  });

  it('ends on its own time limit and on the caller’s signal, whatever the adapter does', async () => {
    const hanging = {
      [Symbol.asyncIterator]: () => ({ next: () => new Promise<never>(() => {}) }),
    };
    state.stream = () => hanging;
    expect(await call({ timeoutMs: 20 })).toMatchObject({ status: 'refused', reason: 'timeout' });

    const controller = new AbortController();
    const running = call({ signal: controller.signal });
    controller.abort(new Error('the job was stopped'));
    expect(await running).toMatchObject({ status: 'refused', reason: 'aborted' });
  });

  it('sends nothing that still looks like a secret', async () => {
    const secret = ['sk', 'ant', 'Zx9'.repeat(14)].join('-');
    expect(await call({ input: { problem: secret } })).toMatchObject({
      status: 'refused',
      reason: 'prompt_rejected',
    });
    expect(state.requests).toEqual([]);
  });

  it('does not lose the answer when the cost cannot be recorded', async () => {
    recordSettledProviderCost.mockRejectedValueOnce(new Error('ledger down'));
    expect(await call()).toMatchObject({ status: 'ok', costMicrousd: expect.any(Number) });
  });

  it('never writes the report into a log', async () => {
    state.stream = () => {
      throw new Error(`upstream said: ${MARKER}`);
    };
    expect(await call()).toMatchObject({ status: 'refused', reason: 'provider_error' });
    expect(JSON.stringify(logged)).not.toContain(MARKER);
  });
});

describe('stableFamilySlot', () => {
  it('refuses a tier with no family or with several', () => {
    expect(() => stableFamilySlot('nobody', 'fast')).toThrow('names 0 stable');
    expect(() => stableFamilySlot('anthropic', 'frontier')).toThrow(/names [2-9]/);
  });
});

describe('platformCallCeilingMicrousd', () => {
  it('is above what a call of that size costs', async () => {
    const result = await call();
    const ceiling = platformCallCeilingMicrousd({
      family: FAST,
      promptId: 'improvement.candidate_comparison',
      maxInputChars: 4_000,
      maxOutputTokens: 100,
    });
    expect(ceiling).toBeGreaterThan(result.costMicrousd);
  });
});
