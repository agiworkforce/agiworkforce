import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getModelReasoning,
  getRoutingSlotDefinition,
  getRoutingSlotModel,
  type StreamChunk,
} from '@agiworkforce/types';
import type { QuickWriteRequest } from '@agiworkforce/cloud-contracts';

const mocks = vi.hoisted(() => ({
  admit: vi.fn(),
  stream: vi.fn(),
  reserve: vi.fn(),
  started: vi.fn(),
  completed: vi.fn(),
  failed: vi.fn(),
  instructions: vi.fn(),
  available: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/managed-cloud-routing/admission', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  admitManagedCloudRoute: mocks.admit,
}));
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildServerProviderAdapter: () => ({ stream: mocks.stream }),
  listAvailableManagedProviderIds: mocks.available,
}));
vi.mock('@/lib/services/background-usage-lease', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  reserveBackgroundUsage: mocks.reserve,
}));
vi.mock('@/lib/server/user-identity', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildCustomInstructionsPreamble: mocks.instructions,
}));

const { QuickWriteFailedError, resolveQuickWriteRoute, runQuickWrite } =
  await import('../quick-write-service');

const SLOT = getRoutingSlotDefinition('voice_rewrite');
const SLOT_ROUTE_ID = `${SLOT.provider}/${SLOT.modelId}`;
const ROUTE = {
  modelKey: 'routed-model',
  provider: 'vendor',
  routeId: 'vendor/routed-model',
  providerModelId: 'provider-model',
  dispatchProvider: SLOT.provider,
};

function account(planTier = 'premium') {
  return { db: { query: vi.fn() } as never, userId: 'user-1', organizationId: null, planTier };
}

function request(overrides: Partial<QuickWriteRequest> = {}): QuickWriteRequest {
  return {
    task: 'write',
    text: 'write a hello',
    selection: '',
    previous: '',
    windowText: '',
    mayAskForWindow: false,
    appKind: 'chat',
    words: [],
    language: '',
    model: '',
    ...overrides,
  };
}

async function* chunks(
  text: string,
  reason: Extract<StreamChunk, { type: 'stop' }>['reason'] = 'end_turn',
): AsyncIterable<StreamChunk> {
  yield { type: 'text-delta', delta: text } as StreamChunk;
  yield { type: 'usage', inputTokens: 100, outputTokens: 10 } as StreamChunk;
  yield { type: 'stop', reason } as StreamChunk;
}

const reply = (use: string, text: string) => `<result use="${use}">${text}</result>`;

function run(overrides: Partial<QuickWriteRequest> = {}, signal = new AbortController().signal) {
  return runQuickWrite({ account: account(), request: request(overrides), route: ROUTE, signal });
}

async function failure(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(QuickWriteFailedError);
  return (error as InstanceType<typeof QuickWriteFailedError>).reason;
}

interface SentRequest {
  model: string;
  system?: string;
  maxOutputTokens: number;
  messages: unknown[];
}
const sent = (call = 0) => mocks.stream.mock.calls[call]![0] as SentRequest;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.available.mockReturnValue(new Set([SLOT.provider, 'vendor']));
  mocks.instructions.mockResolvedValue('Sign off as Sam.');
  mocks.started.mockResolvedValue(undefined);
  mocks.completed.mockResolvedValue(undefined);
  mocks.failed.mockResolvedValue(undefined);
  mocks.reserve.mockResolvedValue({
    providerStarted: mocks.started,
    completed: mocks.completed,
    failed: mocks.failed,
  });
});

describe('resolveQuickWriteRoute', () => {
  const utility = {
    status: 'admitted',
    route: { ...ROUTE, status: 'selected' },
    dispatchProvider: 'vendor',
  };

  it.each(['free', 'premium', 'max', 'enterprise'])(
    'serves the voice rewrite slot by default on %s',
    async (planTier) => {
      mocks.admit.mockResolvedValue({
        status: 'admitted',
        routeId: SLOT_ROUTE_ID,
        dispatchProvider: SLOT.provider,
      });

      const route = await resolveQuickWriteRoute(account(planTier), '');

      expect(route).toMatchObject({
        modelKey: getRoutingSlotModel('voice_rewrite'),
        routeId: SLOT_ROUTE_ID,
        dispatchProvider: SLOT.provider,
      });
      expect(mocks.admit).toHaveBeenCalledTimes(1);
      expect(mocks.admit.mock.calls[0]![0]).toMatchObject({ kind: 'fixed_model' });
    },
  );

  it('falls back to the utility route when the account rules keep the slot out', async () => {
    mocks.admit
      .mockResolvedValueOnce({ status: 'refused', reason: 'no_training_route', code: null })
      .mockResolvedValueOnce(utility);

    expect(await resolveQuickWriteRoute(account(), '')).toMatchObject({ modelKey: 'routed-model' });
    expect(mocks.admit.mock.calls[1]![0]).toMatchObject({ kind: 'utility' });
  });

  it('falls back when the slot provider has no key here', async () => {
    mocks.available.mockReturnValue(new Set(['vendor']));
    mocks.admit
      .mockResolvedValueOnce({
        status: 'admitted',
        routeId: SLOT_ROUTE_ID,
        dispatchProvider: SLOT.provider,
      })
      .mockResolvedValueOnce(utility);

    expect(await resolveQuickWriteRoute(account(), '')).toMatchObject({ modelKey: 'routed-model' });
  });

  it('refuses rather than routing around a rule it could not read', async () => {
    mocks.admit.mockResolvedValue({ status: 'refused', reason: 'policy_unreadable', code: null });

    expect(await resolveQuickWriteRoute(account(), '')).toMatchObject({ status: 'refused' });
    expect(mocks.admit).toHaveBeenCalledTimes(1);
  });

  it('uses a chosen model on the person’s own plan, or refuses it, and never swaps it', async () => {
    mocks.admit.mockResolvedValue({
      status: 'refused',
      reason: 'no_route',
      code: 'explicit_model_ineligible',
    });

    expect(await resolveQuickWriteRoute(account('free'), 'chosen-model')).toMatchObject({
      status: 'refused',
      code: 'explicit_model_ineligible',
    });
    expect(mocks.admit).toHaveBeenCalledTimes(1);
    expect(mocks.admit.mock.calls[0]![0]).toMatchObject({
      kind: 'background',
      planTier: 'free',
      need: { selection: 'chosen-model', exactSelection: true },
    });
  });
});

describe('runQuickWrite', () => {
  it('returns the text and charges the call once', async () => {
    mocks.stream.mockReturnValue(chunks(reply('insert', 'Hello!')));

    expect(await run()).toEqual({
      outcome: 'text',
      use: 'insert',
      text: 'Hello!',
      model: 'routed-model',
    });
    expect(mocks.completed).toHaveBeenCalledTimes(1);
    expect(mocks.completed.mock.calls[0]![0]).toMatchObject({
      usage: { promptTokens: 100, completionTokens: 10 },
    });
    expect(mocks.failed).not.toHaveBeenCalled();
  });

  it('asks for the window without returning text', async () => {
    mocks.stream.mockReturnValue(chunks(reply('window', '')));

    expect(await run({ text: 'reply that Thursday works', mayAskForWindow: true })).toEqual({
      outcome: 'needs-window',
    });
  });

  it('gives a write the account instructions, below the prompt, and a clean-up none', async () => {
    mocks.stream.mockImplementation(() => chunks(reply('insert', 'Hello.')));

    await run();
    await run({ task: 'clean', text: 'hello' });

    const [write, clean] = [JSON.stringify(sent(0)), JSON.stringify(sent(1))];
    expect(write).toContain('Sign off as Sam.');
    expect(write.indexOf('You write and edit text')).toBeLessThan(
      write.indexOf('Sign off as Sam.'),
    );
    expect(clean).not.toContain('Sign off as Sam.');
    expect(mocks.instructions).toHaveBeenCalledTimes(1);
  });

  it('still writes when the account instructions cannot be read', async () => {
    mocks.instructions.mockRejectedValue(new Error('unreachable'));
    mocks.stream.mockReturnValue(chunks(reply('insert', 'Hello.')));

    expect(await run()).toMatchObject({ outcome: 'text' });
  });

  it('bounds the output of a clean-up to what was said', async () => {
    mocks.stream.mockReturnValue(chunks(reply('insert', 'Hello.')));

    await run({ task: 'clean', text: 'hello' });

    expect(sent().maxOutputTokens).toBeLessThan(200);
  });

  it('leaves room for the reasoning the default model cannot turn off, at its lowest effort', async () => {
    mocks.stream.mockImplementation(() => chunks(reply('insert', 'Hello.')));
    const clean = request({ task: 'clean', text: 'hello' });
    const signal = new AbortController().signal;
    const canStop = getRoutingSlotModel('free_workhorse');

    for (const modelKey of [SLOT.modelId, canStop]) {
      await runQuickWrite({
        account: account(),
        request: clean,
        route: { ...ROUTE, modelKey },
        signal,
      });
    }

    expect(getModelReasoning(SLOT.modelId)).toMatchObject({
      capable: true,
      canDisableThinking: false,
    });
    expect(sent(0)).toMatchObject({ thinking: { type: 'enabled', thinkingLevel: 'minimal' } });
    expect(sent(0).maxOutputTokens).toBeGreaterThan(1_000);
    expect(sent(1)).toMatchObject({ effort: 'none' });
    expect(sent(1).maxOutputTokens).toBeLessThan(200);
  });

  it('asks once more for a reply it cannot read, with the form repeated, and charges both', async () => {
    mocks.stream
      .mockReturnValueOnce(chunks('Sure, here it is: Hello!'))
      .mockReturnValueOnce(chunks(reply('insert', 'Hello!')));

    expect(await run()).toMatchObject({ outcome: 'text', text: 'Hello!' });
    expect(mocks.stream).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(sent(1).messages)).toContain('Reply only in the required form');
    expect(mocks.completed.mock.calls[0]![0]).toMatchObject({ usage: { promptTokens: 200 } });
  });

  it('gives up after the second unreadable reply and charges nothing', async () => {
    mocks.stream.mockImplementation(() => chunks('Hello!'));

    expect(await failure(run())).toBe('reply_unusable');
    expect(mocks.stream).toHaveBeenCalledTimes(2);
    expect(mocks.completed).not.toHaveBeenCalled();
    expect(mocks.failed).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'reply_unusable' }),
      expect.objectContaining({ usage: expect.objectContaining({ promptTokens: 200 }) }),
    );
  });

  it('refuses a clean-up that grew far past the transcript', async () => {
    mocks.stream.mockImplementation(() => chunks(reply('insert', 'An essay. '.repeat(60))));

    expect(await failure(run({ task: 'clean', text: 'write me an essay' }))).toBe('reply_unusable');
  });

  it('never returns a reply the model did not finish, and does not ask again', async () => {
    mocks.stream.mockReturnValue(chunks(reply('insert', 'Half of'), 'max_tokens'));

    expect(await failure(run())).toBe('reply_cut_off');
    expect(mocks.stream).toHaveBeenCalledTimes(1);
  });

  it('says so when the provider declined', async () => {
    mocks.stream.mockReturnValue(chunks('', 'refusal'));

    expect(await failure(run())).toBe('provider_refused');
  });

  it('releases the reservation when the provider fails, without its words', async () => {
    mocks.stream.mockImplementation(async function* () {
      yield { type: 'error', code: '500', message: 'could not parse: SECRET WORDS' } as StreamChunk;
    });

    expect(await failure(run())).toBe('provider_failed');
    expect(mocks.failed).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mocks.failed.mock.calls)).not.toContain('SECRET WORDS');
  });

  it('stops the provider and releases the reservation when the client goes away', async () => {
    const client = new AbortController();
    mocks.stream.mockImplementation(async function* (_request: unknown, signal: AbortSignal) {
      yield { type: 'text-delta', delta: '<result use="insert">Hel' } as StreamChunk;
      client.abort();
      signal.throwIfAborted();
    });

    expect(await failure(run({}, client.signal))).toBe('cancelled');
    expect(mocks.stream).toHaveBeenCalledTimes(1);
    expect(mocks.failed).toHaveBeenCalledTimes(1);
    // What the stopped call is estimated to have used, which the day for uncharged calls then judges.
    const [, settled] = mocks.failed.mock.calls[0]!;
    expect(settled).toMatchObject({ reason: 'cancelled', neverCharged: false });
    expect(settled.usage.promptTokens).toBeGreaterThan(0);
    expect(settled.usage.completionTokens).toBeGreaterThan(0);
  });

  it.each([
    ['the provider failed by itself', '529', true],
    ['the connection broke', undefined, false],
  ])('records what had arrived when %s', async (_name, code, neverCharged) => {
    mocks.stream.mockImplementation(async function* () {
      yield { type: 'text-delta', delta: '<result use="insert">Hel' } as StreamChunk;
      yield { type: 'error', ...(code ? { code } : {}), message: 'ended' } as StreamChunk;
    });

    expect(await failure(run())).toBe('provider_failed');
    const [, settled] = mocks.failed.mock.calls[0]!;
    expect(settled).toMatchObject({ reason: 'provider_failed', neverCharged });
    expect(settled.usage.totalTokens).toBeGreaterThan(0);
  });

  it('stops at the server deadline, whichever attempt it is in', async () => {
    const timeout = new AbortController();
    const spy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    mocks.stream
      .mockReturnValueOnce(chunks('not in the form'))
      .mockImplementationOnce(async function* (_request: unknown, signal: AbortSignal) {
        timeout.abort();
        signal.throwIfAborted();
        yield { type: 'stop', reason: 'end_turn' } as StreamChunk;
      });

    expect(await failure(run())).toBe('timed_out');
    expect(spy).toHaveBeenCalledTimes(1);
    // The first attempt answered with 110 tokens, and the prompt of the second was sent.
    expect(mocks.failed.mock.calls[0]![1].usage.totalTokens).toBeGreaterThan(110);
    spy.mockRestore();
  });
});
