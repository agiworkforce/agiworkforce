import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AGENT_EVENT_SCHEMA_VERSION,
  getDefaultModelFor,
  getModelMetadataById,
  type StreamChunk,
} from '@agiworkforce/types';

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  started: vi.fn(),
  finalize: vi.fn(),
  runToolLoop: vi.fn(),
  providerStream: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  reserveManagedUsageRequest: mocks.reserve,
  markManagedUsageProviderStarted: mocks.started,
  finalizeManagedUsageRequest: mocks.finalize,
}));
vi.mock('@/lib/services/aggregator-routing', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  dispatchProviderForSelectedRoute: () => 'tool-provider',
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-providers', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ADAPTER_PROVIDERS: { 'tool-provider': {} },
  resolveWireMode: () => 'legacy-web',
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  runToolLoop: mocks.runToolLoop,
}));

vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildServerProviderAdapter: () => ({
    stream: (_request: unknown, signal: AbortSignal) => mocks.providerStream(signal),
  }),
}));

const { completeArtifactPrompt } = await import('../artifact-runtime-service');
const { ManagedUsageRequestError } = await import('@/lib/services/managed-usage-request-service');

const ROUTE = {
  provider: 'deepseek',
  providerModelId: 'provider-model',
  modelKey: 'tool-model',
  routeId: 'route-1',
};

const PUBLISHED = {
  kind: 'published' as const,
  publishedArtifactId: '6f1c2a7e-0b1d-4c3e-9a8f-1234567890ab',
};

const CONNECTOR_PLAN = {
  mcpTools: [
    {
      serverId: 'linear',
      toolName: 'list_issues',
      qualifiedName: 'mcp__linear__list_issues',
      origin: 'connector',
    },
  ],
  toolApprovalPolicy: 'ask_every_time',
} as never;

function input(overrides: Record<string, unknown> = {}) {
  return {
    db: { query: async () => [{ allowed: true }] } as never,
    userId: 'viewer-1',
    organizationId: null,
    subject: PUBLISHED,
    prompt: 'list my open issues',
    route: ROUTE,
    planTier: 'premium',
    signal: new AbortController().signal,
    plan: null,
    idempotencyKey: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AGI_ARTIFACT_AI_ENABLED', '1');
  mocks.reserve.mockRejectedValue(new Error('stop after the reservation'));
  mocks.started.mockResolvedValue(undefined);
  mocks.finalize.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('completeArtifactPrompt while AI in apps is switched off', () => {
  it('refuses before anything is reserved', async () => {
    vi.stubEnv('AGI_ARTIFACT_AI_ENABLED', undefined);

    const refusal = completeArtifactPrompt(input());

    await expect(refusal).rejects.toBeInstanceOf(ManagedUsageRequestError);
    await expect(refusal).rejects.toMatchObject({ status: 403, code: 'artifact_ai_off' });
    expect(mocks.reserve).not.toHaveBeenCalled();
  });
});

describe('completeArtifactPrompt usage attribution', () => {
  it('reserves on the signed-in viewer and names the published app it ran in', async () => {
    await expect(completeArtifactPrompt(input())).rejects.toThrow('stop after the reservation');

    expect(mocks.reserve).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'viewer-1', artifactSubject: PUBLISHED }),
    );
  });

  it('names an app in the viewer’s own chat the same way', async () => {
    const owned = { kind: 'owned' as const, artifactId: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d' };

    await expect(completeArtifactPrompt(input({ subject: owned }))).rejects.toThrow(
      'stop after the reservation',
    );

    expect(mocks.reserve).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'viewer-1', artifactSubject: owned }),
    );
  });
});

describe('a provider safety block in an artifact run', () => {
  it('runs unattended and fails on the block, never returning the declined sentence', async () => {
    mocks.reserve.mockResolvedValue({ userId: 'viewer-1', idempotencyKey: 'key-1' });
    // What the loop emits for a block on an unattended run (tool-loop.empty-response.test.ts).
    mocks.runToolLoop.mockImplementationOnce(async function* () {
      yield new TextEncoder().encode(
        `data: ${JSON.stringify({
          choices: [
            {
              index: 0,
              delta: {
                x_agent_event: {
                  schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
                  sessionId: 'artifact-session',
                  turnId: 'artifact-turn',
                  sequence: 0,
                  emittedAtMs: 1,
                  event: {
                    type: 'error',
                    message: "The provider's safety system declined this request.",
                    code: 'content_blocked',
                    retryable: false,
                  },
                },
              },
            },
          ],
        })}\n\n`,
      );
    });

    const run = completeArtifactPrompt(input({ plan: CONNECTOR_PLAN }));

    await expect(run).rejects.toThrow("The provider's safety system declined this request.");
    expect(mocks.runToolLoop).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ unattended: true }),
    );
  });
});

describe('artifact tool-loop cancellation', () => {
  it('does not deliver a partial tool-loop result after its request was aborted', async () => {
    const controller = new AbortController();
    const reason = new Error('Artifact request stopped');
    mocks.reserve.mockResolvedValue({ userId: 'viewer-1', idempotencyKey: 'key-1' });
    mocks.runToolLoop.mockImplementationOnce(async function* () {
      yield new TextEncoder().encode(
        'data: {"choices":[{"delta":{"content":"partial result"}}]}\n\n',
      );
      controller.abort(reason);
    });
    await expect(
      completeArtifactPrompt(input({ plan: CONNECTOR_PLAN, signal: controller.signal })),
    ).rejects.toBe(reason);
  });
});

describe('artifact tool-loop text', () => {
  it('keeps the model reasoning out of the text the app receives', async () => {
    mocks.reserve.mockResolvedValue({ userId: 'viewer-1', idempotencyKey: 'key-1' });
    const delta = (content: string) =>
      new TextEncoder().encode(
        `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`,
      );
    mocks.runToolLoop.mockImplementationOnce(async function* () {
      yield delta('<think');
      yield delta('ing>Check the open issues first.</thin');
      yield delta('king>You have three open ');
      yield delta('issues.');
    });

    const text = await completeArtifactPrompt(input({ plan: CONNECTOR_PLAN }));

    expect(text).toBe('You have three open issues.');
  });
});

describe('completeArtifactPrompt prompt-injection boundary', () => {
  it('runs a connector call as a run carrying untrusted content', async () => {
    mocks.reserve.mockResolvedValue({ userId: 'viewer-1', idempotencyKey: 'key-1' });
    mocks.runToolLoop.mockImplementation(async function* () {
      yield* [];
    });

    await completeArtifactPrompt(input({ plan: CONNECTOR_PLAN }));

    expect(mocks.runToolLoop).toHaveBeenCalledOnce();
    const [processed, options] = mocks.runToolLoop.mock.calls[0]! as [
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(processed['untrustedContextPresent']).toBe(true);
    expect(options['unattended']).toBe(true);
  });
});

describe('completeArtifactPrompt and the operator switches (S-F57)', () => {
  const loopSubject = async (extra: Record<string, unknown>) => {
    mocks.reserve.mockResolvedValue({ userId: 'viewer-1', idempotencyKey: 'key-1' });
    mocks.runToolLoop.mockImplementation(async function* () {
      yield* [];
    });
    await completeArtifactPrompt(input({ plan: CONNECTOR_PLAN, ...extra }));
    const [processed] = mocks.runToolLoop.mock.calls[0]! as [Record<string, unknown>];
    return processed['killSwitchSubject'];
  };

  it('reads them for the subject the request carried', async () => {
    const subject = {
      userId: 'viewer-1',
      workspaceId: null,
      role: null,
      plan: 'premium',
      region: null,
      country: 'DE',
      surface: 'web',
      clientVersion: '3.1.0',
    };

    expect(await loopSubject({ killSwitchSubject: subject })).toEqual(subject);
  });

  it('reads them for the account, with country and build unknown, when no request carried one', async () => {
    expect(await loopSubject({})).toMatchObject({
      userId: 'viewer-1',
      workspaceId: null,
      plan: 'premium',
      country: null,
      clientVersion: null,
      unknownFacts: ['country', 'clientVersion'],
    });
  });
});

describe('what an artifact call that ends early settles at', () => {
  const PRICED_MODEL = getDefaultModelFor('premium', 'chat');
  const PRICED_ROUTE = {
    provider: getModelMetadataById(PRICED_MODEL)!.provider,
    providerModelId: PRICED_MODEL,
    modelKey: PRICED_MODEL,
    routeId: undefined,
  };
  const USAGE: StreamChunk = { type: 'usage', inputTokens: 25_000, outputTokens: 4_000 };
  const TEXT: StreamChunk = {
    type: 'text-delta',
    delta: 'The answer so far, long enough to count.',
  };
  const STOP: StreamChunk = { type: 'stop', reason: 'end_turn' };

  async function settledAfter(chunks: StreamChunk[], ending: 'done' | 'aborted') {
    const controller = new AbortController();
    mocks.reserve.mockResolvedValue({ userId: 'viewer-1', idempotencyKey: 'key-1' });
    mocks.providerStream.mockImplementation(async function* () {
      yield* chunks;
      if (ending === 'aborted') {
        controller.abort(new Error('the tab closed'));
        controller.signal.throwIfAborted();
      }
    });
    const run = completeArtifactPrompt(
      input({ route: PRICED_ROUTE, signal: controller.signal, prompt: 'x'.repeat(3_500) }),
    );
    await run.catch(() => undefined);
    expect(mocks.finalize).toHaveBeenCalledTimes(1);
    return mocks.finalize.mock.calls[0]![0] as Record<string, unknown>;
  }

  it('charges a viewer who leaves after the model answered what the full answer costs', async () => {
    const full = await settledAfter([TEXT, USAGE, STOP], 'done');
    mocks.finalize.mockClear();
    const left = await settledAfter([TEXT, USAGE], 'aborted');

    expect(full['actualCostMicrousd']).toBeGreaterThan(0);
    expect(left).toMatchObject({
      outcome: 'completed',
      stopped: true,
      actualCostMicrousd: full['actualCostMicrousd'],
    });
  });

  it('prices the prompt and the text that arrived when no counts did', async () => {
    const left = await settledAfter([TEXT], 'aborted');

    expect(left).toMatchObject({ outcome: 'completed', stopped: true });
    expect(left['actualCostMicrousd']).toBeGreaterThan(0);
  });

  it('charges nothing to a viewer who leaves before the model wrote anything, and books an estimate', async () => {
    const before = await settledAfter([], 'aborted');
    expect(before).toMatchObject({ outcome: 'failed', actualCostMicrousd: 0 });
    mocks.finalize.mockClear();
    const thinking: StreamChunk = { type: 'thinking-delta', delta: 'Let me see. '.repeat(50) };
    const thought = await settledAfter([thinking], 'aborted');
    expect(thought).toMatchObject({ outcome: 'failed', actualCostMicrousd: 0 });

    const booked = [before, thought].map((end) => Number(end['absorbedProviderCostMicrousd']));
    expect(booked[0]).toBeGreaterThan(0);
    expect(booked[1]).toBeGreaterThan(booked[0]!);
  });

  it('books an estimate for an empty answer that came without counts', async () => {
    const empty = await settledAfter([STOP], 'done');
    expect(empty).toMatchObject({ outcome: 'failed', actualCostMicrousd: 0 });
    expect(Number(empty['absorbedProviderCostMicrousd'])).toBeGreaterThan(0);
  });

  it.each([
    ['503', true],
    ['400', undefined],
  ])('says whether the provider alone failed the call, for status %s', async (code, fault) => {
    const failed = await settledAfter(
      [USAGE, { type: 'error', message: 'the provider answered', code, retryable: false }],
      'done',
    );
    expect(failed['absorbedProviderCostMicrousd']).toBeGreaterThan(0);
    expect(failed['neverCharged']).toBe(fault);
  });

  it('records what a failed provider call cost without charging the viewer', async () => {
    const failed = await settledAfter(
      [TEXT, USAGE, { type: 'error', message: 'upstream failed', retryable: false } as StreamChunk],
      'done',
    );

    expect(failed).toMatchObject({ outcome: 'failed', actualCostMicrousd: 0 });
    expect(failed['absorbedProviderCostMicrousd']).toBeGreaterThan(0);
  });

  it('charges nothing for an answer with nothing in it, and books what it cost', async () => {
    const empty = await settledAfter([USAGE, STOP], 'done');

    expect(empty).toMatchObject({ outcome: 'failed', actualCostMicrousd: 0 });
    expect(empty['absorbedProviderCostMicrousd']).toBeGreaterThan(0);
  });
});
