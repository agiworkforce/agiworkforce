import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/services/managed-usage-accounting-service');
type ScanModule1 = typeof import('@/lib/services/managed-usage-request-service');
type TurnPersistenceModule = typeof import('./assistant-turn-persistence');
type FreeLaneStateModule = typeof import('@/lib/services/free-lane/runtime-state-service');

vi.mock('server-only', () => ({}));

const persistenceMocks = vi.hoisted(() => ({
  execute: vi.fn(async (..._args: unknown[]) => undefined),
  // A conversation that has never branched: the single-statement write.
  query: vi.fn(async (..._args: unknown[]) => [{ active_leaf_message_id: null }]),
}));
vi.mock('@/lib/server/neon-db', () => {
  const pool = {
    execute: persistenceMocks.execute,
    query: persistenceMocks.query,
    transaction: (run: (tx: unknown) => Promise<unknown>) => run(pool),
  };
  return { getNeonDb: () => pool };
});

const events: string[] = [];
const finalize = vi.fn(async (_input: unknown) => {
  events.push('settled');
  return {
    requestStatus: 'completed' as const,
    operationResult: 'finalized' as const,
    settlementStatus: 'succeeded' as const,
    actualCostCents: 11,
  };
});
const delivered = vi.fn(async (_input: unknown) => {
  events.push('delivered');
});
const settleFreeTrialRequest = vi.fn(async (_input: unknown) => {
  events.push('free-settled');
});
const appendCloudAgentEvents = vi.fn(
  async (_db: unknown, input: { envelopes: readonly { event: { state?: string } }[] }) => {
    events.push('event-persisted');
    return { state: input.envelopes.at(-1)?.event.state ?? 'running' };
  },
);
const transitionCloudAgentRun = vi.fn(async (_db: unknown, input: { state: string }) => ({
  state: input.state,
}));
const readCloudAgentRunAssistantText = vi.fn(async (_db: unknown, _input: unknown) => ({
  text: '',
  lastSequence: -1,
  interactiveCards: [],
}));
const recordCloudAgentRunSettledUsage = vi.fn(async (_db: unknown, _input: unknown) => {
  events.push('usage-recorded');
  return null;
});

vi.mock('@/lib/services/managed-usage-accounting-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  finalizeObservedManagedUsage: (input: unknown) => finalize(input),
}));

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  usageCreditsEnabled: vi.fn(async () => false),
  estimateMicrousdOf: (source: { estimatedCostMicrousd?: number; estimatedCostCents: number }) =>
    source.estimatedCostMicrousd ?? Math.round(source.estimatedCostCents) * 10_000,

  markManagedUsageClientDelivered: (input: unknown) => delivered(input),
  MANAGED_CHAT_CONTRACT_VERSION: 'fixture-contract-version',
  ManagedUsageRequestError: class ManagedUsageRequestError extends Error {
    constructor(
      message: string,
      public status: number,
      public code: string,
    ) {
      super(message);
      this.name = 'ManagedUsageRequestError';
    }
  },
  createManagedUsageErrorBody: vi.fn(),
  fingerprintManagedUsageRequest: vi.fn(() => 'fixture-fingerprint'),
  parseManagedUsageIdempotencyKey: vi.fn(
    (header: string | null) => header ?? 'fixture-idempotency-key',
  ),
  reserveManagedUsageRequest: vi.fn(),
  resolveManagedQuotaRecovery: vi.fn(() => null),
  UPGRADE_HREF: '/pricing',
  finalizeManagedUsageRequest: vi.fn(),
  markManagedUsageProviderStarted: vi.fn(),
}));

vi.mock('@/lib/services/free-trial-service', () => ({
  getFreeTrialPublicUsage: vi.fn(),
  estimateFreeTurnHoldMicrousd: () => 0,
  FREE_BUDGET_REACHED_ERROR_CLASS: 'free_trial_token_budget_reached',
  isEventPromotedRequest: () => false,
  settleFreeTrialRequest: (input: unknown) => settleFreeTrialRequest(input),
  FREE_TRIAL_MODEL: 'fixture-free-trial-model',
  isFreePlanTier: () => false,
  isFreeTrialRequest: () => false,
  beginFreeTrialRequest: vi.fn(),
  applyFreeTrialProviderBudget: vi.fn(),
  createFreeTrialToolSpend: vi.fn(),
  fitsFreeTrialWindow: vi.fn(() => true),
  freeTrialResetAt: vi.fn(async () => null),
  freeTrialRetryAfterSeconds: vi.fn(() => undefined),
  scopeFreeTrialToolSpend: vi.fn(),
}));

const observeFreeLaneSettlement = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/free-lane/runtime-state-service', async (importOriginal) => ({
  ...(await importOriginal<FreeLaneStateModule>()),
  observeFreeLaneSettlement,
}));

vi.mock('@/lib/services/cloud-agent-run-service', () => ({
  APPROVAL_CHECKPOINT_TTL_HOURS: 24,
  appendCloudAgentEvents: (db: unknown, input: unknown) =>
    appendCloudAgentEvents(db, input as { envelopes: readonly { event: { state?: string } }[] }),
  transitionCloudAgentRun: (db: unknown, input: unknown) =>
    transitionCloudAgentRun(db, input as { state: string }),
  recordCloudAgentRunSettledUsage: (db: unknown, input: unknown) =>
    recordCloudAgentRunSettledUsage(db, input),
  readCloudAgentRunAssistantText: (db: unknown, input: unknown) =>
    readCloudAgentRunAssistantText(db, input),
  findActiveCloudAgentRunForConversation: async () => null,
}));

vi.mock('@/lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

// Passes through to the real save; records what the stream asked it to record.
const persistCalls = vi.hoisted(() => vi.fn());
vi.mock('./assistant-turn-persistence', async (importOriginal) => {
  const actual = await importOriginal<TurnPersistenceModule>();
  return {
    ...actual,
    persistAssistantTurn: (params: Parameters<typeof actual.persistAssistantTurn>[0]) => {
      persistCalls(params);
      return actual.persistAssistantTurn(params);
    },
  };
});

import {
  accumulateObservedProviderUsage,
  addToolSpend,
  createObservedProviderUsage,
  observedProviderUsageLedgerMicrousd,
} from '@/lib/services/managed-usage-accounting-service';
import { nativeServerToolMicrousdPerRequest } from '@/lib/web-search/native-search-pricing';
import type { PersistedResearchReport } from '@/lib/services/research-report-service';
import {
  buildManagedAgentStream,
  managedAgentReportedFailureCode,
  type ManagedAgentStreamInput,
} from './managed-agent-stream';
import { recordStoppedRunAssistantTurn } from './stopped-run-turn';
import type { ProcessedRequest } from './request-processor';
import {
  INTERACTIVE_CARDS_MAX_PER_MESSAGE,
  AGENT_EVENT_SCHEMA_VERSION,
  SAFETY_DECLINED_ANSWER,
  DEFAULT_RESEARCH_DELIVERABLE,
} from '@agiworkforce/types';
import type { AgentEvent } from '@agiworkforce/types/protocol';

const processed = {
  provider: 'anthropic',
  chatRequest: { model: 'claude-test' },
  managedUsage: {
    db: { query: vi.fn() },
    userId: 'user-1',
    idempotencyKey: 'agi.chat.web.send.message-1',
    requestHash: 'hash-1',
    leaseToken: 'lease-1',
    estimatedCostCents: 4,
  },
} as unknown as ProcessedRequest;

async function* completedGenerator(): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  yield encoder.encode('data: {"choices":[{"delta":{"content":"hello"}}]}\n\n');
  yield encoder.encode('data: [DONE]\n\n');
}

async function* failedGenerator(): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  yield encoder.encode(
    'data: {"choices":[{"delta":{"x_stream_error":{"message":"upstream failed"}}}]}\n\n',
  );
  yield encoder.encode('data: [DONE]\n\n');
}

async function* silentGenerator(): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  yield encoder.encode('data: [DONE]\n\n');
}

async function* canonicalEventGenerator(
  state: 'awaiting_input' | 'cancelled' = 'awaiting_input',
): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  yield encoder.encode(
    `data: ${JSON.stringify({
      choices: [
        {
          delta: {
            x_agent_event: {
              schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
              sessionId: 'conversation-1',
              turnId: 'turn-1',
              sequence: 0,
              emittedAtMs: 1_752_780_000_000,
              event: {
                type: 'task-state-changed',
                taskId: 'turn-1',
                state,
                summary: state === 'cancelled' ? 'Cancelled by the user' : 'Approval required',
              },
            },
          },
          index: 0,
        },
      ],
    })}\n\n`,
  );
  yield encoder.encode('data: [DONE]\n\n');
}

async function* canonicalTerminalGenerator(
  terminalEvents: AgentEvent[],
  onText?: () => void,
): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  yield encoder.encode('data: {"choices":[{"delta":{"content":"Partial answer"}}]}\n\n');
  onText?.();
  for (const [sequence, event] of terminalEvents.entries()) {
    yield encoder.encode(
      `data: ${JSON.stringify({
        choices: [
          {
            delta: {
              x_agent_event: {
                schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
                sessionId: 'conversation-1',
                turnId: 'turn-1',
                sequence,
                emittedAtMs: 1_752_780_000_000,
                event,
              },
            },
            index: 0,
          },
        ],
      })}\n\n`,
    );
  }
  yield encoder.encode('data: [DONE]\n\n');
}

const PLAN_CARD = {
  schemaVersion: 1,
  cardId: 'tool-plan-fixture',
  kind: 'itinerary.v1',
  createdAt: '2026-11-28T00:00:00.000Z',
  fallback: { headline: 'Three days in Lisbon', text: '1. Castelo de São Jorge (Day 1)' },
  producedBy: { toolCallId: 'tool-plan-fixture', toolName: 'plan_itinerary' },
  body: {
    title: 'Three days in Lisbon',
    summary: '',
    summarySources: [],
    region: { label: 'Lisbon, Portugal', timeZone: 'Europe/Lisbon' },
    places: [{ status: 'unresolved', query: 'Castelo de São Jorge', reason: 'not_looked_up' }],
    stops: [
      {
        id: 's1',
        pin: 1,
        placeIndex: 0,
        dayLabel: 'Day 1',
        startTimeLabel: '9:00',
        note: '',
        sources: [],
      },
    ],
    route: { status: 'unavailable', reason: 'provider_unavailable', unresolvedStopCount: 0 },
  },
};

async function* cardGenerator(
  count = 1,
  trailingCards: readonly unknown[] = [],
): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  yield encoder.encode('data: {"choices":[{"delta":{"content":"Choose a map."}}]}\n\n');
  for (let index = 0; index < count; index += 1) {
    const cardId = `tool-map-fixture-${index}`;
    yield encoder.encode(
      `data: ${JSON.stringify({
        choices: [
          {
            delta: {
              x_interactive_card: {
                card: {
                  schemaVersion: 1,
                  cardId,
                  kind: 'map-search.v1',
                  createdAt: '2026-08-11T00:00:00.000Z',
                  fallback: { headline: 'Map search', text: 'Map search: coffee near Austin' },
                  producedBy: { toolCallId: cardId, toolName: 'search_maps' },
                  body: {
                    title: 'Coffee near Austin',
                    query: 'coffee near Austin',
                    actions: [
                      {
                        provider: 'google_maps',
                        label: 'Open in Google Maps',
                        url: 'https://www.google.com/maps/search/?api=1&query=coffee%20near%20Austin',
                      },
                    ],
                  },
                },
              },
            },
          },
        ],
      })}\n\n`,
    );
  }
  for (const card of trailingCards) {
    yield encoder.encode(
      `data: ${JSON.stringify({ choices: [{ delta: { x_interactive_card: { card } }, index: 0 }] })}\n\n`,
    );
  }
  yield encoder.encode('data: [DONE]\n\n');
}

async function* researchGenerator(): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  const line = (delta: unknown) =>
    encoder.encode(`data: ${JSON.stringify({ choices: [{ delta, index: 0 }] })}\n\n`);
  yield line({ content: '<thinking>I should check two outlets.</thinking>' });
  yield line({ content: '# Report\n\nHeadline one.[1] Headline two.[2]' });
  yield line({
    x_search_results: {
      content: [
        {
          type: 'web_search_result',
          url: 'https://a.example/1',
          title: 'Outlet A',
          encrypted_content: 'first',
          position: 1,
        },
        {
          type: 'web_search_result',
          url: 'https://b.example/2',
          title: 'Outlet B',
          encrypted_content: 'second',
          position: 2,
        },
      ],
    },
  });
  yield encoder.encode('data: [DONE]\n\n');
}

/**
 * A turn that hands a step to the user's machine: a device-step request, the
 * awaiting-input transition, the pause, and then the stream ends. No terminal
 * model answer, because the answer is waiting on the device.
 */
async function* deviceStepPauseGenerator(): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  const line = (delta: unknown) =>
    encoder.encode(`data: ${JSON.stringify({ choices: [{ delta, index: 0 }] })}\n\n`);
  yield line({ content: 'Let me read that file.' });
  yield line({
    x_device_step_request: {
      tool_call_id: 'call-1',
      name: 'device_read_file',
      device_id: 'device-abc',
      device_name: 'Work MacBook',
      summary: 'Read notes.md in Documents',
      input: { rootId: 'root-1', path: 'notes.md' },
      expires_at_ms: 1_757_800_900_000,
    },
  });
  yield encoder.encode('data: [DONE]\n\n');
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let output = '';
  while (true) {
    const next = await reader.read();
    if (next.done) return output;
    output += decoder.decode(next.value);
    if (output.includes('[DONE]')) events.push('terminal-visible');
  }
}

describe('managed agent stream', () => {
  it('keeps a journaled turn running and settles it when the reader disconnects mid-stream', async () => {
    finalize.mockClear();
    transitionCloudAgentRun.mockClear();
    const usage = createObservedProviderUsage();
    const onTerminal = vi.fn(async () => undefined);
    const encoder = new TextEncoder();
    let produced = 0;
    async function* slowTurn(): AsyncGenerator<Uint8Array> {
      for (const word of ['one ', 'two ', 'three ']) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        produced += 1;
        yield encoder.encode(`data: {"choices":[{"delta":{"content":"${word}"}}]}\n\n`);
      }
      yield encoder.encode('data: [DONE]\n\n');
    }
    let drain: Promise<void> | undefined;
    const stream = buildManagedAgentStream({
      generator: slowTurn(),
      processed: {
        ...processed,
        conversationId: '0190a000-0000-7000-8000-00000000000b',
        assistantMessageId: '0190a000-0000-7000-8000-00000000000c',
        conversationIsTemporary: false,
      } as ProcessedRequest,
      usage,
      userId: 'user-1',
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
      onTerminal,
      runJournal: {
        db: processed.managedUsage!.db,
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
      },
      survivesReaderDisconnect: (pending) => {
        drain = pending;
      },
    });

    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();
    expect(drain).toBeDefined();
    await drain;

    expect(produced).toBe(3);
    expect(onTerminal).toHaveBeenCalledExactlyOnceWith('completed');
    expect(finalize).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'tool_loop_completed', cancelled: false }),
    );
    expect(transitionCloudAgentRun).not.toHaveBeenCalledWith(
      processed.managedUsage!.db,
      expect.objectContaining({ state: 'cancelled' }),
    );
  });

  it.each([false, true])(
    'recognizes a final canonical failed/error pair with journal=%s',
    async (journaled) => {
      finalize.mockClear();
      delivered.mockClear();
      transitionCloudAgentRun.mockClear();
      persistenceMocks.execute.mockClear();
      const usage = createObservedProviderUsage();
      const onTerminal = vi.fn(async () => undefined);
      await readAll(
        buildManagedAgentStream({
          generator: canonicalTerminalGenerator(
            [
              {
                type: 'error',
                message: 'No pending tool call.',
                code: 'approval_resume_missing_tool_call',
              },
              { type: 'task-state-changed', taskId: 'turn-1', state: 'failed' },
              { type: 'stop', reason: 'error' },
            ],
            () => accumulateObservedProviderUsage(usage, { inputTokens: 120, outputTokens: 40 }),
          ),
          processed: {
            ...processed,
            conversationId: '0190a000-0000-7000-8000-00000000000b',
            assistantMessageId: '0190a000-0000-7000-8000-00000000000c',
            conversationIsTemporary: false,
          } as ProcessedRequest,
          usage,
          userId: 'user-1',
          completionReason: 'tool_loop_completed',
          cancellationReason: 'client_cancelled_tool_loop',
          onTerminal,
          ...(journaled
            ? {
                runJournal: {
                  db: processed.managedUsage!.db,
                  userId: 'user-1',
                  runId: '0190a000-0000-7000-8000-000000000001',
                },
              }
            : {}),
        }),
      );
      expect(finalize).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          reason: 'tool_loop_completed_reported_failure',
          cancelled: true,
          attempt: { outcome: 'failed' },
          usage: expect.objectContaining({ providerCalls: 1, inputTokens: 120, outputTokens: 40 }),
        }),
      );
      expect(delivered).not.toHaveBeenCalled();
      expect(onTerminal).toHaveBeenCalledExactlyOnceWith('failed');
      if (journaled) {
        expect(transitionCloudAgentRun).toHaveBeenCalledWith(
          processed.managedUsage!.db,
          expect.objectContaining({ state: 'failed' }),
        );
      }
      const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
        String(sql).includes('insert into web_messages'),
      );
      expect(JSON.parse(String((call?.[1] as unknown[] | undefined)?.[7]))).toMatchObject({
        truncated: true,
      });
    },
  );

  it.each<{ name: string; terminalEvents: AgentEvent[] }>([
    {
      name: 'error event only',
      terminalEvents: [{ type: 'error', message: 'Recoverable step error' }],
    },
    { name: 'error stop only', terminalEvents: [{ type: 'stop', reason: 'error' }] },
    {
      name: 'failed state only',
      terminalEvents: [{ type: 'task-state-changed', taskId: 'turn-1', state: 'failed' }],
    },
    ...(['partial', 'timed_out', 'awaiting_input'] as const).map((state) => ({
      name: `${state} with error stop`,
      terminalEvents: [
        { type: 'task-state-changed', taskId: 'turn-1', state },
        { type: 'stop', reason: 'error' },
      ] as AgentEvent[],
    })),
    {
      name: 'failed with refusal',
      terminalEvents: [
        { type: 'task-state-changed', taskId: 'turn-1', state: 'failed' },
        { type: 'stop', reason: 'refusal' },
      ],
    },
    {
      name: 'later recovered state',
      terminalEvents: [
        { type: 'task-state-changed', taskId: 'turn-1', state: 'failed' },
        { type: 'stop', reason: 'error' },
        { type: 'task-state-changed', taskId: 'turn-1', state: 'ready_for_review' },
      ],
    },
    {
      name: 'cancelled state superseded by successful stop',
      terminalEvents: [
        { type: 'task-state-changed', taskId: 'turn-1', state: 'cancelled' },
        { type: 'stop', reason: 'end-turn' },
      ],
    },
    {
      name: 'later successful stop',
      terminalEvents: [
        { type: 'task-state-changed', taskId: 'turn-1', state: 'failed' },
        { type: 'stop', reason: 'error' },
        { type: 'stop', reason: 'end-turn' },
      ],
    },
  ])('does not broaden terminal failure classification for $name', async ({ terminalEvents }) => {
    finalize.mockClear();
    delivered.mockClear();
    const onTerminal = vi.fn(async () => undefined);
    await readAll(
      buildManagedAgentStream({
        generator: canonicalTerminalGenerator(terminalEvents),
        processed,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        onTerminal,
      }),
    );
    expect(finalize).toHaveBeenCalledWith(
      expect.objectContaining({ cancelled: false, attempt: { outcome: 'completed' } }),
    );
    expect(delivered).toHaveBeenCalledOnce();
    expect(onTerminal).toHaveBeenCalledExactlyOnceWith('completed');
  });

  it('preserves a later cancellation after a canonical failed/error pair', async () => {
    const onTerminal = vi.fn(async () => undefined);
    await readAll(
      buildManagedAgentStream({
        generator: canonicalTerminalGenerator([
          { type: 'task-state-changed', taskId: 'turn-1', state: 'failed' },
          { type: 'stop', reason: 'error' },
          { type: 'stop', reason: 'cancelled' },
        ]),
        processed: { ...processed, estimatedPromptTokens: 120 } as ProcessedRequest,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        onTerminal,
      }),
    );
    expect(onTerminal).toHaveBeenCalledExactlyOnceWith('cancelled');
  });

  it('keeps explicit failure codes ahead of canonical error codes', async () => {
    finalize.mockClear();
    async function* failureWithCanonicalCode(): AsyncGenerator<Uint8Array> {
      yield new TextEncoder().encode(
        'data: {"choices":[{"delta":{"x_stream_error":{"code":"provider_rate_limited"}}}]}\n\n',
      );
      yield* canonicalTerminalGenerator([
        { type: 'error', message: 'Canonical error', code: 'other_error' },
        { type: 'task-state-changed', taskId: 'turn-1', state: 'failed' },
        { type: 'stop', reason: 'error' },
      ]);
    }
    await readAll(
      buildManagedAgentStream({
        generator: failureWithCanonicalCode(),
        processed,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
      }),
    );
    expect(finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        attempt: { outcome: 'failed', errorClass: 'provider_rate_limited' },
      }),
    );
  });

  it('preserves consumed free-tier usage for a canonical failed/error pair', async () => {
    settleFreeTrialRequest.mockClear();
    const usage = createObservedProviderUsage();
    addToolSpend(usage, 7_000);
    await readAll(
      buildManagedAgentStream({
        generator: canonicalTerminalGenerator(
          [
            { type: 'task-state-changed', taskId: 'turn-1', state: 'failed' },
            { type: 'stop', reason: 'error' },
          ],
          () => accumulateObservedProviderUsage(usage, { inputTokens: 90, outputTokens: 30 }),
        ),
        processed: {
          ...processed,
          managedUsage: undefined,
          freeTrial: {
            kind: 'free_trial',
            userId: 'free-user',
            requestId: 'free-canonical-failed-request',
          },
        } as ProcessedRequest,
        usage,
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
      }),
    );
    expect(settleFreeTrialRequest).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'failed',
        attempt: { outcome: 'failed' },
        cost: expect.objectContaining({
          tokenMicrousd: observedProviderUsageLedgerMicrousd(usage, {
            provider: 'anthropic',
            model: 'claude-test',
          }),
          toolMicrousd: 7_000,
        }),
        usage: expect.objectContaining({
          promptTokens: 90,
          completionTokens: 30,
          totalTokens: 120,
        }),
      }),
    );
  });

  it('counts what a Free lane turn used against the route that served it', async () => {
    const laneTurn = async (succeeds: boolean, tokens: number) => {
      const usage = createObservedProviderUsage();
      await readAll(
        buildManagedAgentStream({
          generator: canonicalTerminalGenerator(
            succeeds
              ? [{ type: 'stop', reason: 'end-turn' }]
              : [
                  { type: 'task-state-changed', taskId: 'turn-1', state: 'failed' },
                  { type: 'stop', reason: 'error' },
                ],
            () =>
              tokens > 0 &&
              accumulateObservedProviderUsage(usage, { inputTokens: tokens, outputTokens: 5 }),
          ),
          processed: {
            ...processed,
            answersWithoutTools: true,
            freeLane: { dispatchedRouteId: 'lane/route' },
          } as unknown as ProcessedRequest,
          usage,
          completionReason: 'tool_loop_completed',
          cancellationReason: 'client_cancelled_tool_loop',
        }),
      );
    };
    observeFreeLaneSettlement.mockClear();

    await laneTurn(true, 90);
    await laneTurn(false, 40);
    await laneTurn(false, 0);

    const observed = (inputTokens: number, succeeded: boolean) => [
      { routeId: 'lane/route', usage: { inputTokens, outputTokens: 5 }, succeeded },
    ];
    expect(observeFreeLaneSettlement.mock.calls).toEqual([observed(90, true), observed(40, false)]);
  });

  it('charges nothing when a turn without tools fails after part of its answer', async () => {
    const failedTurn = async (over: Partial<ProcessedRequest>) => {
      const usage = createObservedProviderUsage();
      await readAll(
        buildManagedAgentStream({
          generator: canonicalTerminalGenerator(
            [
              { type: 'task-state-changed', taskId: 'turn-1', state: 'failed' },
              { type: 'stop', reason: 'error' },
            ],
            () => accumulateObservedProviderUsage(usage, { inputTokens: 90, outputTokens: 30 }),
          ),
          processed: { ...processed, answersWithoutTools: true, ...over } as ProcessedRequest,
          usage,
          completionReason: 'tool_loop_completed',
          cancellationReason: 'client_cancelled_tool_loop',
        }),
      );
      return observedProviderUsageLedgerMicrousd(usage, {
        provider: 'anthropic',
        model: 'claude-test',
      });
    };

    settleFreeTrialRequest.mockClear();
    const spent = await failedTurn({
      managedUsage: undefined,
      freeTrial: { kind: 'free_trial', userId: 'free-user', requestId: 'free-plain-failed' },
    } as never);
    expect(spent).toBeGreaterThan(0);
    expect(settleFreeTrialRequest).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'failed',
        cost: {
          tokenMicrousd: 0,
          toolMicrousd: 0,
          absorbedMicrousd: spent,
          oneCallMicrousd: spent,
        },
      }),
    );

    finalize.mockClear();
    await failedTurn({});
    expect(finalize).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ uncharged: true }));
  });

  it.each(['free_trial_token_budget_reached', 'free_promotion_turn_limit'])(
    'charges what a turn without tools was given before our own limit stopped it (%s)',
    async (code) => {
      settleFreeTrialRequest.mockClear();
      const usage = createObservedProviderUsage();
      await readAll(
        buildManagedAgentStream({
          generator: canonicalTerminalGenerator(
            [
              { type: 'error', message: 'Limit reached.', code, retryable: false },
              { type: 'task-state-changed', taskId: 'turn-1', state: 'failed' },
              { type: 'stop', reason: 'error' },
            ],
            () => accumulateObservedProviderUsage(usage, { inputTokens: 90, outputTokens: 30 }),
          ),
          processed: {
            ...processed,
            answersWithoutTools: true,
            managedUsage: undefined,
            freeTrial: { kind: 'free_trial', userId: 'free-user', requestId: 'free-limit' },
          } as unknown as ProcessedRequest,
          usage,
          completionReason: 'tool_loop_completed',
          cancellationReason: 'client_cancelled_tool_loop',
        }),
      );

      expect(settleFreeTrialRequest).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          cost: {
            tokenMicrousd: observedProviderUsageLedgerMicrousd(usage, {
              provider: 'anthropic',
              model: 'claude-test',
            }),
            toolMicrousd: 0,
          },
        }),
      );
    },
  );

  it.each([false, true])(
    'classifies canonical cancellation at EOF with journal=%s',
    async (journaled) => {
      finalize.mockClear();
      delivered.mockClear();
      transitionCloudAgentRun.mockClear();
      persistenceMocks.execute.mockClear();
      const onTerminal = vi.fn(async () => undefined);
      const usage = createObservedProviderUsage();
      const stream = buildManagedAgentStream({
        generator: canonicalTerminalGenerator(
          [
            { type: 'task-state-changed', taskId: 'turn-1', state: 'cancelled' },
            { type: 'stop', reason: 'cancelled' },
          ],
          () => accumulateObservedProviderUsage(usage, { inputTokens: 120, outputTokens: 40 }),
        ),
        processed: {
          ...processed,
          estimatedPromptTokens: 3_000,
          conversationId: '0190a000-0000-7000-8000-00000000000b',
          assistantMessageId: '0190a000-0000-7000-8000-00000000000c',
          conversationIsTemporary: false,
        } as ProcessedRequest,
        usage,
        userId: 'user-1',
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        onTerminal,
        ...(journaled
          ? {
              runJournal: {
                db: processed.managedUsage!.db,
                userId: 'user-1',
                runId: '0190a000-0000-7000-8000-000000000001',
              },
            }
          : {}),
      });

      const output = await readAll(stream);

      expect(output.match(/data: \[DONE\]/g)).toHaveLength(1);
      expect(finalize).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          reason: 'client_cancelled_tool_loop',
          cancelled: true,
          attempt: { outcome: 'cancelled' },
          usage: expect.objectContaining({ providerCalls: 1, inputTokens: 120, outputTokens: 40 }),
        }),
      );
      expect(delivered).not.toHaveBeenCalled();
      expect(onTerminal).toHaveBeenCalledExactlyOnceWith('cancelled');
      expect(transitionCloudAgentRun).not.toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ state: 'ready_for_review' }),
      );
      if (journaled) {
        expect(transitionCloudAgentRun).toHaveBeenCalledWith(
          processed.managedUsage!.db,
          expect.objectContaining({ state: 'cancelled' }),
        );
      }
      const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
        String(sql).includes('insert into web_messages'),
      );
      expect(JSON.parse(String((call?.[1] as unknown[] | undefined)?.[7]))).toMatchObject({
        truncated: true,
      });
    },
  );

  it('estimates stopped text when canonical cancellation arrives before provider usage', async () => {
    finalize.mockClear();
    const usage = createObservedProviderUsage();
    await readAll(
      buildManagedAgentStream({
        generator: canonicalTerminalGenerator([{ type: 'stop', reason: 'cancelled' }]),
        processed: { ...processed, estimatedPromptTokens: 3_000 } as ProcessedRequest,
        usage,
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
      }),
    );
    expect(usage.providerCalls).toBe(1);
    expect(usage.inputTokens).toBe(3_000);
    expect(usage.outputTokens).toBeGreaterThan(0);
    expect(finalize).toHaveBeenCalledWith(
      expect.objectContaining({ usage, attempt: { outcome: 'cancelled' } }),
    );
  });

  it('preserves reported failure precedence over a canonical cancellation', async () => {
    finalize.mockClear();
    const onTerminal = vi.fn(async () => undefined);
    async function* failedThenCancelled(): AsyncGenerator<Uint8Array> {
      yield* failedGenerator();
      yield* canonicalTerminalGenerator([{ type: 'stop', reason: 'cancelled' }]);
    }
    await readAll(
      buildManagedAgentStream({
        generator: failedThenCancelled(),
        processed,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        onTerminal,
      }),
    );
    expect(finalize).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: { outcome: 'failed', errorClass: undefined } }),
    );
    expect(onTerminal).toHaveBeenCalledExactlyOnceWith('failed');
  });

  it('preserves completion when the final canonical stop is end-turn', async () => {
    delivered.mockClear();
    const onTerminal = vi.fn(async () => undefined);
    await readAll(
      buildManagedAgentStream({
        generator: canonicalTerminalGenerator([{ type: 'stop', reason: 'end-turn' }]),
        processed,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        onTerminal,
      }),
    );
    expect(delivered).toHaveBeenCalledOnce();
    expect(onTerminal).toHaveBeenCalledExactlyOnceWith('completed');
  });

  it('keeps observed free-tier cost when canonical cancellation ends the stream', async () => {
    settleFreeTrialRequest.mockClear();
    const usage = createObservedProviderUsage();
    addToolSpend(usage, 7_000);
    await readAll(
      buildManagedAgentStream({
        generator: canonicalTerminalGenerator([{ type: 'stop', reason: 'cancelled' }], () =>
          accumulateObservedProviderUsage(usage, { inputTokens: 90, outputTokens: 30 }),
        ),
        processed: {
          ...processed,
          managedUsage: undefined,
          freeTrial: {
            kind: 'free_trial',
            userId: 'free-user',
            requestId: 'free-cancelled-request',
          },
        } as ProcessedRequest,
        usage,
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
      }),
    );
    expect(settleFreeTrialRequest).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: 'cancelled',
        attempt: { outcome: 'cancelled' },
        cost: expect.objectContaining({
          tokenMicrousd: observedProviderUsageLedgerMicrousd(usage, {
            provider: 'anthropic',
            model: 'claude-test',
          }),
          toolMicrousd: 7_000,
        }),
        usage: expect.objectContaining({
          promptTokens: 90,
          completionTokens: 30,
          totalTokens: 120,
        }),
      }),
    );
  });

  it('withholds the generator terminal event until durable settlement succeeds', async () => {
    events.length = 0;
    finalize.mockClear();
    delivered.mockClear();

    const stream = buildManagedAgentStream({
      generator: completedGenerator(),
      processed,
      usage: createObservedProviderUsage(),
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
    });

    const output = await readAll(stream);

    expect(output.match(/data: \[DONE\]/g)).toHaveLength(1);
    expect(events).toEqual(['settled', 'delivered', 'terminal-visible']);
  });

  it.each([true, false])(
    'settles a generator-reported cancellation with run journal=%s as cancelled',
    async (withJournal) => {
      finalize.mockClear();
      delivered.mockClear();
      transitionCloudAgentRun.mockClear();
      const onTerminal = vi.fn(async (_outcome: unknown) => undefined);
      await readAll(
        buildManagedAgentStream({
          generator: canonicalEventGenerator('cancelled'),
          processed,
          usage: createObservedProviderUsage(),
          completionReason: 'tool_loop_completed',
          cancellationReason: 'client_cancelled_tool_loop',
          ...(withJournal
            ? { runJournal: { db: {} as never, userId: 'user-1', runId: 'run-1' } }
            : {}),
          onTerminal,
        }),
      );
      expect(finalize).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: 'client_cancelled_tool_loop',
          cancelled: true,
          attempt: { outcome: 'cancelled' },
        }),
      );
      expect(delivered).not.toHaveBeenCalled();
      expect(onTerminal).toHaveBeenCalledWith('cancelled');
      expect(transitionCloudAgentRun).not.toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ state: 'ready_for_review' }),
      );
    },
  );

  it('finalizes cancellation without emitting a terminal event', async () => {
    events.length = 0;
    finalize.mockClear();
    const generator = completedGenerator();
    const stream = buildManagedAgentStream({
      generator,
      processed,
      usage: createObservedProviderUsage(),
      completionReason: 'research_completed',
      cancellationReason: 'client_cancelled_research',
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();

    expect(finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'client_cancelled_research',
        cancelled: true,
        attempt: { outcome: 'cancelled' },
      }),
    );
  });

  it('bills a stop that lands before the first provider step reported usage', async () => {
    finalize.mockClear();
    const usage = createObservedProviderUsage();
    const stream = buildManagedAgentStream({
      generator: completedGenerator(),
      processed: { ...processed, estimatedPromptTokens: 3_000 } as ProcessedRequest,
      usage,
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();

    const settledUsage = (finalize.mock.calls.at(-1)?.[0] as { usage: typeof usage }).usage;
    expect(settledUsage.providerCalls).toBe(1);
    expect(settledUsage.inputTokens).toBe(3_000);
    expect(settledUsage.outputTokens).toBeGreaterThan(0);
  });

  it('still releases a stop before anything reached the reader', async () => {
    finalize.mockClear();
    async function* stalledGenerator(): AsyncGenerator<Uint8Array> {
      yield new TextEncoder().encode(': keep-alive\n\n');
      yield new TextEncoder().encode('data: [DONE]\n\n');
    }
    const stream = buildManagedAgentStream({
      generator: stalledGenerator(),
      processed: { ...processed, estimatedPromptTokens: 3_000 } as ProcessedRequest,
      usage: createObservedProviderUsage(),
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();

    const settledUsage = (finalize.mock.calls.at(-1)?.[0] as { usage: { providerCalls: number } })
      .usage;
    expect(settledUsage.providerCalls).toBe(0);
  });

  it('keeps a step as reported once the usage of the step that delivered the text arrived', async () => {
    finalize.mockClear();
    const usage = createObservedProviderUsage();
    async function* reportedStep(): AsyncGenerator<Uint8Array> {
      const encoder = new TextEncoder();
      yield encoder.encode('data: {"choices":[{"delta":{"content":"hello"}}]}\n\n');
      accumulateObservedProviderUsage(usage, { inputTokens: 120, outputTokens: 40 });
      yield encoder.encode(': keep-alive\n\n');
      yield encoder.encode('data: [DONE]\n\n');
    }
    const stream = buildManagedAgentStream({
      generator: reportedStep(),
      processed: { ...processed, estimatedPromptTokens: 3_000 } as ProcessedRequest,
      usage,
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.read();
    await reader.cancel();

    const settledUsage = (finalize.mock.calls.at(-1)?.[0] as { usage: typeof usage }).usage;
    expect(settledUsage).toMatchObject({ providerCalls: 1, inputTokens: 120, outputTokens: 40 });
  });

  it('bills a later step the reader stops before that step reported usage', async () => {
    finalize.mockClear();
    const usage = createObservedProviderUsage();
    accumulateObservedProviderUsage(usage, { inputTokens: 120, outputTokens: 40 });
    const stream = buildManagedAgentStream({
      generator: completedGenerator(),
      processed: { ...processed, estimatedPromptTokens: 3_000 } as ProcessedRequest,
      usage,
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();

    const settledUsage = (finalize.mock.calls.at(-1)?.[0] as { usage: typeof usage }).usage;
    expect(settledUsage.providerCalls).toBe(2);
    expect(settledUsage.inputTokens).toBe(3_120);
    expect(settledUsage.outputTokens).toBeGreaterThan(40);
  });

  it('releases an error response with no observed usage instead of charging an estimate', async () => {
    finalize.mockClear();
    const stream = buildManagedAgentStream({
      generator: failedGenerator(),
      processed,
      usage: createObservedProviderUsage(),
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
    });

    const output = await readAll(stream);

    expect(output).toContain('x_stream_error');
    expect(output).toContain('data: [DONE]');
    expect(finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'tool_loop_completed_reported_failure',
        cancelled: true,
        attempt: { outcome: 'failed', errorClass: undefined },
      }),
    );
  });

  it('reads the error code a reported failure carries', () => {
    const encoder = new TextEncoder();
    expect(
      managedAgentReportedFailureCode(
        encoder.encode(
          'data: {"choices":[{"delta":{"x_stream_error":{"message":"slow down","code":"provider_rate_limited"}}}]}\n\n',
        ),
      ),
    ).toBe('provider_rate_limited');
    expect(
      managedAgentReportedFailureCode(
        encoder.encode('data: {"choices":[{"delta":{"x_stream_error":{"message":"failed"}}}]}\n\n'),
      ),
    ).toBeUndefined();
    expect(managedAgentReportedFailureCode(encoder.encode('data: [DONE]\n\n'))).toBeUndefined();
  });

  it('leaves the delivery marker alone on a released turn the provider rejected', async () => {
    events.length = 0;
    finalize.mockClear();
    delivered.mockClear();

    const stream = buildManagedAgentStream({
      generator: failedGenerator(),
      processed,
      usage: createObservedProviderUsage(),
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
    });

    await readAll(stream);

    expect(finalize).toHaveBeenCalledWith(expect.objectContaining({ cancelled: true }));
    expect(delivered).not.toHaveBeenCalled();
    expect(events).not.toContain('delivered');
  });

  it('records all observed provider tokens for a free-tier tool loop before completion', async () => {
    events.length = 0;
    settleFreeTrialRequest.mockClear();
    const usage = createObservedProviderUsage();
    accumulateObservedProviderUsage(usage, {
      inputTokens: 90,
      outputTokens: 30,
      webSearchRequests: 2,
    });
    addToolSpend(usage, 7_000);
    const freeProcessed = {
      ...processed,
      managedUsage: undefined,
      freeTrial: {
        kind: 'free_trial',
        userId: 'free-user',
        requestId: 'free-request',
      },
    } as ProcessedRequest;

    const stream = buildManagedAgentStream({
      generator: completedGenerator(),
      processed: freeProcessed,
      usage,
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
    });

    await readAll(stream);

    expect(settleFreeTrialRequest).toHaveBeenCalledWith({
      reservation: {
        kind: 'free_trial',
        userId: 'free-user',
        requestId: 'free-request',
      },
      outcome: 'completed',
      attempt: { outcome: 'completed' },
      provider: 'anthropic',
      model: 'claude-test',
      cost: {
        tokenMicrousd: observedProviderUsageLedgerMicrousd(usage, {
          provider: 'anthropic',
          model: 'claude-test',
        }),
        toolMicrousd: 2 * nativeServerToolMicrousdPerRequest('anthropic', 'web_search') + 7_000,
        serverToolMicrousd: 2 * nativeServerToolMicrousdPerRequest('anthropic', 'web_search'),
      },
      usage: expect.objectContaining({
        promptTokens: 90,
        completionTokens: 30,
        totalTokens: 120,
      }),
    });
    expect(events).toEqual(['free-settled', 'terminal-visible']);
  });

  it('releases a free-tier reservation when the tool loop fails before usage', async () => {
    settleFreeTrialRequest.mockClear();
    const freeProcessed = {
      ...processed,
      managedUsage: undefined,
      freeTrial: {
        kind: 'free_trial',
        userId: 'free-user',
        requestId: 'free-failed-request',
      },
    } as ProcessedRequest;

    await readAll(
      buildManagedAgentStream({
        generator: failedGenerator(),
        processed: freeProcessed,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
      }),
    );

    expect(settleFreeTrialRequest).toHaveBeenCalledWith({
      reservation: freeProcessed.freeTrial,
      outcome: 'failed',
      attempt: { outcome: 'failed' },
      provider: 'anthropic',
      model: 'claude-test',
      cost: { tokenMicrousd: 0, toolMicrousd: 0, absorbedMicrousd: 0, oneCallMicrousd: 0 },
      usage: expect.objectContaining({ totalTokens: 0 }),
    });
  });

  describe('what a turn that failed had delivered', () => {
    const spent = () => ({
      ...createObservedProviderUsage(),
      providerCalls: 1,
      inputTokens: 4_000,
      outputTokens: 600,
    });
    const settledAs = async (
      generator: AsyncGenerator<Uint8Array>,
      over: Partial<ManagedAgentStreamInput> = {},
    ) => {
      finalize.mockClear();
      await readAll(
        buildManagedAgentStream({
          generator,
          processed,
          usage: spent(),
          completionReason: 'tool_loop_completed',
          cancellationReason: 'client_cancelled_tool_loop',
          ...over,
        }),
      );
      expect(finalize).toHaveBeenCalledTimes(1);
      return finalize.mock.calls[0]?.[0] as { uncharged?: boolean };
    };
    const report = (over: Partial<PersistedResearchReport>): PersistedResearchReport => ({
      id: '0190a000-0000-7000-8000-00000000000a',
      queryId: 'request-failed-research',
      userId: 'user-fixture',
      requestId: 'request-failed-research',
      query: 'Which pilot lines shipped in 2026?',
      title: '',
      summary: '',
      content: '',
      citations: [],
      steps: [],
      status: 'failed',
      sourcesConsulted: 0,
      createdAt: '2026-09-13T00:00:00.000Z',
      updatedAt: '2026-09-13T00:01:34.000Z',
      ...over,
    });

    it('charges nothing when it delivered nothing', async () => {
      expect(await settledAs(failedGenerator())).toMatchObject({ uncharged: true });
    });

    it('charges what it used once a tool was at work', async () => {
      async function* toolThenFailure(): AsyncGenerator<Uint8Array> {
        yield* canonicalTerminalGenerator([
          { type: 'tool-use-start', toolUseId: 'call-1', name: 'web_search' },
        ]);
        yield* failedGenerator();
      }
      expect(await settledAs(toolThenFailure())).not.toHaveProperty('uncharged');
    });

    it('charges what it used when the provider searched inside its own turn', async () => {
      const usage = { ...spent(), webSearchRequests: 2 };
      expect(await settledAs(failedGenerator(), { usage })).not.toHaveProperty('uncharged');
    });

    it('charges nothing for research that failed with no source and no report', async () => {
      async function* failedResearch(): AsyncGenerator<Uint8Array> {
        yield new TextEncoder().encode(
          `data: ${JSON.stringify({
            choices: [{ delta: { content: 'Deep research could not complete.' } }],
          })}\n\n`,
        );
        yield* failedGenerator();
      }
      const settled = await settledAs(failedResearch(), { getResearchReport: () => report({}) });
      expect(settled).toMatchObject({ uncharged: true });

      const withSources = await settledAs(failedResearch(), {
        getResearchReport: () => report({ sourcesConsulted: 12 }),
      });
      expect(withSources).not.toHaveProperty('uncharged');
    });
  });

  it('persists canonical activity before making it visible and preserves an awaiting-input terminal', async () => {
    events.length = 0;
    finalize.mockClear();
    appendCloudAgentEvents.mockClear();
    transitionCloudAgentRun.mockClear();

    const stream = buildManagedAgentStream({
      generator: canonicalEventGenerator(),
      processed,
      usage: createObservedProviderUsage(),
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
      runJournal: {
        db: processed.managedUsage!.db,
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
      },
    });

    const output = await readAll(stream);

    expect(output).toContain('x_agent_event');
    expect(events[0]).toBe('event-persisted');
    expect(appendCloudAgentEvents).toHaveBeenCalledOnce();
    expect(finalize).toHaveBeenCalledWith(
      expect.objectContaining({ cancelled: false, attempt: { outcome: 'completed' } }),
    );
    expect(transitionCloudAgentRun).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ state: 'ready_for_review' }),
    );
  });

  it('settles a device pause once, and its resume once more', async () => {
    events.length = 0;
    finalize.mockClear();

    const paused = await readAll(
      buildManagedAgentStream({
        generator: deviceStepPauseGenerator(),
        processed,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
      }),
    );

    expect(paused).toContain('x_device_step_request');
    expect(finalize).toHaveBeenCalledOnce();

    // The resume is a second reservation on a second request, so the pair must
    // settle twice in total and never twice for the same one.
    await readAll(
      buildManagedAgentStream({
        generator: completedGenerator(),
        processed,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_device_resume_completed',
        cancellationReason: 'client_cancelled_tool_loop_device_resume',
      }),
    );

    expect(finalize).toHaveBeenCalledTimes(2);
    expect(events.filter((entry) => entry === 'settled')).toHaveLength(2);
  });

  it('prices a journaled in-request run from the same settlement that charged the user', async () => {
    recordCloudAgentRunSettledUsage.mockClear();
    const usage = createObservedProviderUsage();
    accumulateObservedProviderUsage(usage, {
      inputTokens: 820,
      outputTokens: 260,
      reasoningTokens: 40,
    });
    const stream = buildManagedAgentStream({
      generator: completedGenerator(),
      processed,
      usage,
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
      runJournal: {
        db: processed.managedUsage!.db,
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
      },
    });

    await readAll(stream);

    expect(recordCloudAgentRunSettledUsage).toHaveBeenCalledWith(processed.managedUsage!.db, {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      billingIdempotencyKey: 'agi.chat.web.send.message-1',
      usage: {
        providerCalls: 1,
        inputTokens: 820,
        outputTokens: 260,
        reasoningTokens: 40,
        costCents: 11,
        fundedByCredits: false,
      },
    });
  });

  it('marks a journaled run cancelled when its client stream disconnects', async () => {
    transitionCloudAgentRun.mockClear();
    const stream = buildManagedAgentStream({
      generator: completedGenerator(),
      processed,
      usage: createObservedProviderUsage(),
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
      runJournal: {
        db: processed.managedUsage!.db,
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
      },
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();

    expect(transitionCloudAgentRun).toHaveBeenCalledWith(processed.managedUsage!.db, {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      state: 'cancelled',
    });
  });

  it('reports the durable terminal outcome after settlement and before the terminal event', async () => {
    events.length = 0;
    const onTerminal = vi.fn(async (outcome: string) => {
      events.push(`checkpoint-${outcome}`);
    });
    const stream = buildManagedAgentStream({
      generator: completedGenerator(),
      processed,
      usage: createObservedProviderUsage(),
      completionReason: 'tool_resume_completed',
      cancellationReason: 'client_cancelled_tool_resume',
      onTerminal,
    });

    await readAll(stream);

    expect(onTerminal).toHaveBeenCalledWith('completed');
    expect(events).toEqual(['settled', 'delivered', 'checkpoint-completed', 'terminal-visible']);
  });

  it('reports cancellation to the durable checkpoint owner', async () => {
    const onTerminal = vi.fn(async () => undefined);
    const stream = buildManagedAgentStream({
      generator: completedGenerator(),
      processed,
      usage: createObservedProviderUsage(),
      completionReason: 'tool_resume_completed',
      cancellationReason: 'client_cancelled_tool_resume',
      onTerminal,
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();

    expect(onTerminal).toHaveBeenCalledWith('cancelled');
  });

  it('records a run that produced nothing as an unfinished turn, not a completed one', async () => {
    persistenceMocks.execute.mockClear();
    const persistable = {
      ...processed,
      requestId: 'request-silent-fixture',
      conversationId: '0190a000-0000-7000-8000-000000000007',
      assistantMessageId: '0190a000-0000-7000-8000-000000000008',
      conversationIsTemporary: false,
    } as ProcessedRequest;

    await readAll(
      buildManagedAgentStream({
        generator: silentGenerator(),
        processed: persistable,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        userId: 'user-fixture',
      }),
    );

    const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
      String(sql).includes('insert into web_messages'),
    );
    expect(call).toBeDefined();
    const metadata = JSON.parse(String((call?.[1] as unknown[] | undefined)?.[7])) as Record<
      string,
      unknown
    >;
    expect(metadata['truncated']).toBe(true);
    // Stored as the failure it was, so a reload shows an error with Retry.
    expect(metadata['streamError']).toMatchObject({ code: 'empty_response' });
  });

  it('keeps the error cause of a Continue that failed before any text, when nothing blocked it', async () => {
    persistenceMocks.execute.mockClear();
    const continued = {
      ...processed,
      requestId: 'request-continue-fixture',
      conversationId: '0190a000-0000-7000-8000-000000000017',
      assistantMessageId: '0190a000-0000-7000-8000-000000000018',
      conversationIsTemporary: false,
      assistantContinuationSeed: 'The plan starts',
    } as ProcessedRequest;

    await readAll(
      buildManagedAgentStream({
        generator: silentGenerator(),
        processed: continued,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        userId: 'user-fixture',
        safetyDeclined: () => false,
      }),
    );

    const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
      String(sql).includes('insert into web_messages'),
    );
    const metadata = JSON.parse(String((call?.[1] as unknown[] | undefined)?.[7])) as Record<
      string,
      unknown
    >;
    expect(metadata['streamError']).toMatchObject({ code: 'empty_response' });
  });

  it('persists validated cards for a detached turn and caps them before metadata serialization', async () => {
    persistenceMocks.execute.mockClear();
    const persistable = {
      ...processed,
      requestId: 'request-map-fixture',
      conversationId: '0190a000-0000-7000-8000-000000000003',
      assistantMessageId: '0190a000-0000-7000-8000-000000000004',
      conversationIsTemporary: false,
    } as ProcessedRequest;

    await readAll(
      buildManagedAgentStream({
        generator: cardGenerator(INTERACTIVE_CARDS_MAX_PER_MESSAGE + 2),
        processed: persistable,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        userId: 'user-fixture',
      }),
    );

    const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
      String(sql).includes('insert into web_messages'),
    );
    expect(call).toBeDefined();
    const params = call?.[1] as unknown[] | undefined;
    const metadata = JSON.parse(String(params?.[7])) as Record<string, unknown>;
    expect(metadata['interactiveCards']).toHaveLength(INTERACTIVE_CARDS_MAX_PER_MESSAGE);
  });

  it('keeps a plan that arrives after the message already holds its cards', async () => {
    persistenceMocks.execute.mockClear();
    const persistable = {
      ...processed,
      requestId: 'request-plan-fixture',
      conversationId: '0190a000-0000-7000-8000-000000000013',
      assistantMessageId: '0190a000-0000-7000-8000-000000000014',
      conversationIsTemporary: false,
    } as ProcessedRequest;

    await readAll(
      buildManagedAgentStream({
        generator: cardGenerator(INTERACTIVE_CARDS_MAX_PER_MESSAGE, [PLAN_CARD]),
        processed: persistable,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        userId: 'user-fixture',
      }),
    );

    const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
      String(sql).includes('insert into web_messages'),
    );
    const metadata = JSON.parse(String((call?.[1] as unknown[] | undefined)?.[7])) as Record<
      string,
      unknown
    >;
    const ids = (metadata['interactiveCards'] as { cardId: string }[]).map((card) => card.cardId);
    expect(ids).toHaveLength(INTERACTIVE_CARDS_MAX_PER_MESSAGE);
    expect(ids).toContain('tool-plan-fixture');
    expect(ids).toContain('tool-map-fixture-0');
  });

  it('persists the text of the earlier legs before this leg when an inline turn continues a run', async () => {
    persistenceMocks.execute.mockClear();
    readCloudAgentRunAssistantText.mockResolvedValueOnce({
      text: 'Before the approval. ',
      lastSequence: 4,
      interactiveCards: [],
    });
    const persistable = {
      ...processed,
      requestId: 'request-continuation-fixture',
      conversationId: '0190a000-0000-7000-8000-000000000011',
      assistantMessageId: '0190a000-0000-7000-8000-000000000012',
      conversationIsTemporary: false,
    } as ProcessedRequest;

    await readAll(
      buildManagedAgentStream({
        generator: completedGenerator(),
        processed: persistable,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_resume_completed',
        cancellationReason: 'client_cancelled_tool_loop_resume',
        userId: 'user-fixture',
        runJournal: { db: {} as never, userId: 'user-fixture', runId: 'run-continued' },
        persistsRunContinuation: true,
      }),
    );

    expect(readCloudAgentRunAssistantText).toHaveBeenCalledWith(expect.anything(), {
      userId: 'user-fixture',
      runId: 'run-continued',
    });
    const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
      String(sql).includes('insert into web_messages'),
    );
    expect((call?.[1] as unknown[] | undefined)?.[2]).toBe('Before the approval. hello');
  });

  it('persists a research turn as canonical text with the sources it cited', async () => {
    persistenceMocks.execute.mockClear();
    const persistable = {
      ...processed,
      requestId: 'request-research-fixture',
      conversationId: '0190a000-0000-7000-8000-000000000005',
      assistantMessageId: '0190a000-0000-7000-8000-000000000006',
      conversationIsTemporary: false,
    } as ProcessedRequest;

    await readAll(
      buildManagedAgentStream({
        generator: researchGenerator(),
        processed: persistable,
        usage: createObservedProviderUsage(),
        completionReason: 'research_loop_completed',
        cancellationReason: 'client_cancelled_research_loop',
        userId: 'user-fixture',
      }),
    );

    const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
      String(sql).includes('insert into web_messages'),
    );
    const params = call?.[1] as unknown[] | undefined;
    expect(params?.[2]).toBe('# Report\n\nHeadline one.[1] Headline two.[2]');
    const metadata = JSON.parse(String(params?.[7])) as Record<string, unknown>;
    expect(metadata['searchResults']).toMatchObject([
      { url: 'https://a.example/1', title: 'Outlet A', snippet: 'first' },
      { url: 'https://b.example/2', title: 'Outlet B', snippet: 'second' },
    ]);
  });

  it('carries the stored research report onto the turn a reload renders', async () => {
    persistenceMocks.execute.mockClear();
    const persistable = {
      ...processed,
      requestId: 'request-research-report-fixture',
      conversationId: '0190a000-0000-7000-8000-000000000007',
      assistantMessageId: '0190a000-0000-7000-8000-000000000008',
      conversationIsTemporary: false,
    } as ProcessedRequest;

    await readAll(
      buildManagedAgentStream({
        generator: researchGenerator(),
        processed: persistable,
        usage: createObservedProviderUsage(),
        completionReason: 'research_loop_completed',
        cancellationReason: 'client_cancelled_research_loop',
        userId: 'user-fixture',
        getResearchReport: () => ({
          id: '0190a000-0000-7000-8000-00000000000a',
          queryId: 'request-research-report-fixture',
          userId: 'user-fixture',
          requestId: 'request-research-report-fixture',
          query: 'Which pilot lines shipped in 2026?',
          title: 'Report',
          summary: 'Headline one.',
          content: '# Report',
          citations: [],
          steps: [
            {
              id: 'plan-1',
              type: 'search',
              description: 'pilot lines 2026',
              status: 'completed',
            },
          ],
          status: 'completed',
          sourcesConsulted: 2,
          totalDurationMs: 94_000,
          createdAt: '2026-09-13T00:00:00.000Z',
          updatedAt: '2026-09-13T00:01:34.000Z',
        }),
      }),
    );

    const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
      String(sql).includes('insert into web_messages'),
    );
    const metadata = JSON.parse(String((call?.[1] as unknown[] | undefined)?.[7])) as Record<
      string,
      unknown
    >;
    expect(metadata['research']).toEqual({
      phase: 'complete',
      sources: 2,
      steps: [
        { id: 'plan-1', type: 'search', description: 'pilot lines 2026', status: 'completed' },
      ],
      elapsedMs: 94_000,
    });
    // The deterministic link back to `research_reports`: same request id, same
    // user, which is exactly what `/api/research/reports?requestId=` reads by.
    expect(metadata['requestId']).toBe('request-research-report-fixture');
  });

  it('keeps the plan a research run stopped on, and does not call that reply empty', async () => {
    persistenceMocks.execute.mockClear();
    const steps = [
      { id: 'plan-1', type: 'search', description: 'pilot lines 2026', status: 'pending' } as const,
    ];
    const runConfig = {
      sources: { files: false, allowDomains: [], denyDomains: [], connectors: [] },
      deliverable: DEFAULT_RESEARCH_DELIVERABLE,
    };
    await readAll(
      buildManagedAgentStream({
        generator: (async function* () {
          yield new TextEncoder().encode('data: [DONE]\n\n');
        })(),
        processed: {
          ...processed,
          requestId: 'request-research-plan-fixture',
          conversationId: '0190a000-0000-7000-8000-00000000000e',
          assistantMessageId: '0190a000-0000-7000-8000-00000000000f',
          conversationIsTemporary: false,
        } as ProcessedRequest,
        usage: createObservedProviderUsage(),
        completionReason: 'research_loop_completed',
        cancellationReason: 'client_cancelled_research_loop',
        userId: 'user-fixture',
        getResearchReport: () => null,
        getProposedResearchPlan: () => ({
          steps: [...steps],
          runConfig,
          questions: [],
          clarify: [],
          title: 'Pilot lines',
          runId: 'counted-run-1',
        }),
      }),
    );

    const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
      String(sql).includes('insert into web_messages'),
    );
    const metadata = JSON.parse(String((call?.[1] as unknown[] | undefined)?.[7])) as Record<
      string,
      unknown
    >;
    expect(metadata['research']).toEqual({
      phase: 'awaiting_approval',
      sources: 0,
      steps,
      runConfig,
      planTitle: 'Pilot lines',
      runId: 'counted-run-1',
    });
    expect(metadata['truncated']).toBe(false);
    expect(metadata['streamError']).toBeUndefined();
  });

  it('records a run that stopped before its report as interrupted, not complete', async () => {
    persistenceMocks.execute.mockClear();
    const persistable = {
      ...processed,
      requestId: 'request-research-interrupted-fixture',
      conversationId: '0190a000-0000-7000-8000-00000000000b',
      assistantMessageId: '0190a000-0000-7000-8000-00000000000c',
      conversationIsTemporary: false,
    } as ProcessedRequest;

    await readAll(
      buildManagedAgentStream({
        generator: researchGenerator(),
        processed: persistable,
        usage: createObservedProviderUsage(),
        completionReason: 'research_loop_completed',
        cancellationReason: 'client_cancelled_research_loop',
        userId: 'user-fixture',
        getResearchReport: () => ({
          id: '0190a000-0000-7000-8000-00000000000d',
          queryId: 'request-research-interrupted-fixture',
          userId: 'user-fixture',
          requestId: 'request-research-interrupted-fixture',
          query: 'Which pilot lines shipped in 2026?',
          title: '',
          summary: '',
          content: '',
          citations: [],
          steps: [],
          status: 'interrupted',
          sourcesConsulted: 2,
          error: 'Research stopped before the report was written.',
          createdAt: '2026-09-13T00:00:00.000Z',
          updatedAt: '2026-09-13T00:00:20.000Z',
        }),
      }),
    );

    const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
      String(sql).includes('insert into web_messages'),
    );
    const metadata = JSON.parse(String((call?.[1] as unknown[] | undefined)?.[7])) as Record<
      string,
      unknown
    >;
    expect(metadata['research']).toEqual({
      phase: 'interrupted',
      sources: 2,
      error: 'Research stopped before the report was written.',
    });
  });

  it('preserves awaiting-input when disconnect follows a durable approval checkpoint', async () => {
    transitionCloudAgentRun.mockClear();
    const stream = buildManagedAgentStream({
      generator: canonicalEventGenerator(),
      processed,
      usage: createObservedProviderUsage(),
      completionReason: 'tool_resume_completed',
      cancellationReason: 'client_cancelled_tool_resume',
      runJournal: {
        db: processed.managedUsage!.db,
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
      },
      preserveAwaitingInputOnCancel: () => true,
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();

    expect(transitionCloudAgentRun).not.toHaveBeenCalledWith(
      processed.managedUsage!.db,
      expect.objectContaining({ state: 'cancelled' }),
    );
  });
});

describe('the finish reason a managed agent turn is stored with', () => {
  const persistable = {
    ...processed,
    requestId: 'request-finish-reason-fixture',
    conversationId: '0190a000-0000-7000-8000-000000000017',
    assistantMessageId: '0190a000-0000-7000-8000-000000000018',
    conversationIsTemporary: false,
  } as ProcessedRequest;

  function storedMetadata(): Record<string, unknown> {
    const call = persistenceMocks.execute.mock.calls.find(([sql]) =>
      String(sql).includes('insert into web_messages'),
    );
    expect(call).toBeDefined();
    return JSON.parse(String((call?.[1] as unknown[] | undefined)?.[7])) as Record<string, unknown>;
  }

  function stream(generator: AsyncGenerator<Uint8Array>) {
    return buildManagedAgentStream({
      generator,
      processed: persistable,
      usage: createObservedProviderUsage(),
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
      userId: 'user-fixture',
    });
  }

  it('stores the last finish reason the client was sent', async () => {
    persistenceMocks.execute.mockClear();
    async function* cutOff(): AsyncGenerator<Uint8Array> {
      const encoder = new TextEncoder();
      yield encoder.encode('data: {"choices":[{"delta":{"content":"The first half"}}]}\n\n');
      yield encoder.encode('data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n');
      yield encoder.encode('data: [DONE]\n\n');
    }

    await readAll(stream(cutOff()));

    expect(storedMetadata()['finishReason']).toBe('length');
  });

  it('stores no reason when the stream named none', async () => {
    persistenceMocks.execute.mockClear();

    await readAll(stream(completedGenerator()));

    expect(storedMetadata()).toHaveProperty('finishReason', null);
  });

  it('leaves the reason of a turn the reader stopped to the client', async () => {
    persistenceMocks.execute.mockClear();
    const reader = stream(completedGenerator()).getReader();
    await reader.read();
    await reader.cancel();

    expect(storedMetadata()).not.toHaveProperty('finishReason');
  });
});

describe('a turn the person stopped, as stored for every device', () => {
  const RUN_ID = '0190a000-0000-7000-8000-000000000021';
  const LEG_REQUEST_ID = 'request-person-stop-fixture';
  const MESSAGE_ID = '0190a000-0000-7000-8000-000000000028';
  const PHONE_MESSAGE_ID = '0190a000-0000-7000-8000-000000000029';
  const persistable = {
    ...processed,
    requestId: LEG_REQUEST_ID,
    conversationId: '0190a000-0000-7000-8000-000000000027',
    assistantMessageId: MESSAGE_ID,
    conversationIsTemporary: false,
  } as ProcessedRequest;
  const phoneLeg = {
    ...persistable,
    assistantMessageId: undefined,
  } as unknown as ProcessedRequest;

  const store = {
    run: { requestId: LEG_REQUEST_ID, state: 'running', cancellationRequested: false },
    rows: new Map<string, Record<string, unknown>>(),
  };

  // Mirrors the statement's predicate over the run row and the stored rows, so
  // the run's own request id, its state and the leg's request id are separate
  // inputs here as they are in the database. The statement itself is checked
  // against real rows outside this suite.
  function stampStoppedRows(params: unknown[]): number {
    expect(params[0]).toBe(RUN_ID);
    const { run } = store;
    if (!run.cancellationRequested || run.state !== 'cancelled') return 0;
    const [, , , reason, legRequestId, messageId] = params;
    let written = 0;
    for (const [id, row] of store.rows) {
      if (messageId !== null && id !== messageId) continue;
      const ownedByServerWrite =
        row['truncated'] === true &&
        (row['requestId'] === run.requestId || row['requestId'] === legRequestId) &&
        (!('finishReason' in row) || typeof row['finishReason'] === 'string');
      const reference = row['cloudAgentRun'] as { runId?: unknown } | undefined;
      const ownedByClientWrite = reference?.runId === RUN_ID && !('finishReason' in row);
      if (ownedByServerWrite || ownedByClientWrite) {
        row['finishReason'] = reason;
        written += 1;
      }
    }
    return written;
  }

  function storedRow(id = MESSAGE_ID): Record<string, unknown> {
    const row = store.rows.get(id);
    expect(row, 'the turn should have been written').toBeDefined();
    return row ?? {};
  }

  function phoneRow(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      agentActivity: [],
      cloudApproval: null,
      cloudAgentRun: { runId: RUN_ID, runPath: `/api/llm/v1/chat/completions/runs/${RUN_ID}` },
      ...extra,
    };
  }

  beforeEach(() => {
    store.run = { requestId: LEG_REQUEST_ID, state: 'running', cancellationRequested: false };
    store.rows.clear();
    transitionCloudAgentRun.mockImplementation(async (_db: unknown, input: { state: string }) => {
      store.run.state = input.state;
      return { state: input.state };
    });
    appendCloudAgentEvents.mockImplementation(
      async (_db: unknown, input: { envelopes: readonly { event: { state?: string } }[] }) => {
        const state = input.envelopes.at(-1)?.event.state ?? 'running';
        store.run.state = state;
        return { state };
      },
    );
    persistenceMocks.execute.mockImplementation(async (...args: unknown[]) => {
      const sql = String(args[0]);
      const params = (args[1] ?? []) as unknown[];
      if (sql.includes('insert into web_messages')) {
        const id = String(params[0]);
        const incoming = JSON.parse(String(params[7])) as Record<string, unknown>;
        store.rows.set(id, { ...(store.rows.get(id) ?? {}), ...incoming });
        return 1 as unknown as undefined;
      }
      if (sql.includes('update web_messages') && sql.includes('cancellation_requested_at')) {
        return stampStoppedRows(params) as unknown as undefined;
      }
      return undefined;
    });
  });

  afterEach(() => {
    persistenceMocks.execute.mockImplementation(async () => undefined);
    transitionCloudAgentRun.mockImplementation(async (_db: unknown, input: { state: string }) => ({
      state: input.state,
    }));
    appendCloudAgentEvents.mockImplementation(
      async (_db: unknown, input: { envelopes: readonly { event: { state?: string } }[] }) => {
        events.push('event-persisted');
        return { state: input.envelopes.at(-1)?.event.state ?? 'running' };
      },
    );
  });

  function runStream(generator: AsyncGenerator<Uint8Array>, leg = persistable) {
    return buildManagedAgentStream({
      generator,
      processed: leg,
      usage: createObservedProviderUsage(),
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
      userId: 'user-fixture',
      runJournal: { db: processed.managedUsage!.db, userId: 'user-fixture', runId: RUN_ID },
    });
  }

  async function stopFromRoute(): Promise<void> {
    store.run.cancellationRequested = true;
    await recordStoppedRunAssistantTurn({
      userId: 'user-fixture',
      organizationId: null,
      runId: RUN_ID,
    });
  }

  async function dropAfterFirstChunk(leg = persistable): Promise<void> {
    const reader = runStream(completedGenerator(), leg).getReader();
    await reader.read();
    await reader.cancel();
  }

  it('records stopped when the cancel request arrived before the turn was written', async () => {
    store.run.cancellationRequested = true;
    await dropAfterFirstChunk();

    expect(storedRow()).toMatchObject({ truncated: true, finishReason: 'stopped' });
  });

  it('records stopped when the cancel request ends the run before the client drops', async () => {
    store.run.cancellationRequested = true;

    await readAll(runStream(canonicalEventGenerator('cancelled')));

    expect(storedRow()).toMatchObject({ truncated: true, finishReason: 'stopped' });
  });

  it('records stopped when the cancel request lands after the turn was written', async () => {
    await dropAfterFirstChunk();
    expect(storedRow()).not.toHaveProperty('finishReason');

    await stopFromRoute();

    expect(storedRow()).toMatchObject({ truncated: true, finishReason: 'stopped' });
  });

  it('does not record a dropped connection without a cancel request as stopped', async () => {
    await dropAfterFirstChunk();

    expect(storedRow()).toMatchObject({ truncated: true });
    expect(storedRow()).not.toHaveProperty('finishReason');
  });

  it('still records a failure as having no reason, even after a cancel request', async () => {
    store.run.cancellationRequested = true;
    async function* broken(): AsyncGenerator<Uint8Array> {
      yield new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Half"}}]}\n\n');
      throw new Error('provider connection reset');
    }

    const failure = await readAll(runStream(broken())).then(
      () => null,
      (error: unknown) => error,
    );
    expect(String(failure)).toContain('provider connection reset');

    expect(storedRow()).toMatchObject({ truncated: true });
    expect(storedRow()).toHaveProperty('finishReason', null);
  });

  it('leaves a finished turn alone when a late cancel request arrives', async () => {
    await readAll(runStream(completedGenerator()));
    await stopFromRoute();

    expect(storedRow()).toMatchObject({ truncated: false, finishReason: null });
  });

  it('records stopped on a resumed leg whose request is not the run request', async () => {
    store.run.requestId = 'request-run-first-leg';
    store.run.cancellationRequested = true;
    await dropAfterFirstChunk();

    expect(storedRow()).toMatchObject({
      requestId: LEG_REQUEST_ID,
      truncated: true,
      finishReason: 'stopped',
    });
  });

  it('records stopped on a Continue that kept the cut-off reason of the attempt before it', async () => {
    store.rows.set(MESSAGE_ID, {
      requestId: 'request-earlier-attempt',
      truncated: false,
      finishReason: 'length',
    });
    store.run.cancellationRequested = true;
    await dropAfterFirstChunk();

    expect(storedRow()).toMatchObject({ truncated: true, finishReason: 'stopped' });
  });

  it('keeps the cut-off reason when a Continue drops without a cancel request', async () => {
    store.rows.set(MESSAGE_ID, {
      requestId: 'request-earlier-attempt',
      truncated: false,
      finishReason: 'length',
    });
    await dropAfterFirstChunk();

    expect(storedRow()).toMatchObject({ truncated: true, finishReason: 'length' });
  });

  describe('a turn the phone saved itself', () => {
    it('records stopped once the run the person stopped is cancelled', async () => {
      store.rows.set(PHONE_MESSAGE_ID, phoneRow());
      await stopFromRoute();
      expect(storedRow(PHONE_MESSAGE_ID)).not.toHaveProperty('finishReason');

      await dropAfterFirstChunk(phoneLeg);

      expect(store.run.state).toBe('cancelled');
      expect(store.rows.has(MESSAGE_ID)).toBe(false);
      expect(storedRow(PHONE_MESSAGE_ID)).toMatchObject({ finishReason: 'stopped' });
    });

    it('records stopped when the cancel request lands after the run was cancelled', async () => {
      store.rows.set(PHONE_MESSAGE_ID, phoneRow());
      await dropAfterFirstChunk(phoneLeg);
      expect(storedRow(PHONE_MESSAGE_ID)).not.toHaveProperty('finishReason');

      await stopFromRoute();

      expect(storedRow(PHONE_MESSAGE_ID)).toMatchObject({ finishReason: 'stopped' });
    });

    it('does not record a cancelled run without a cancel request as stopped', async () => {
      store.rows.set(PHONE_MESSAGE_ID, phoneRow());
      await dropAfterFirstChunk(phoneLeg);

      expect(store.run.state).toBe('cancelled');
      expect(storedRow(PHONE_MESSAGE_ID)).not.toHaveProperty('finishReason');
    });

    it('leaves a finished run alone when a late cancel request arrives', async () => {
      store.rows.set(PHONE_MESSAGE_ID, phoneRow());
      await readAll(runStream(completedGenerator(), phoneLeg));
      await stopFromRoute();

      expect(store.run.state).toBe('ready_for_review');
      expect(storedRow(PHONE_MESSAGE_ID)).not.toHaveProperty('finishReason');
    });

    it('leaves the reason the phone saved', async () => {
      store.rows.set(PHONE_MESSAGE_ID, phoneRow({ finishReason: 'stop' }));
      store.run.cancellationRequested = true;
      await dropAfterFirstChunk(phoneLeg);

      expect(storedRow(PHONE_MESSAGE_ID)).toMatchObject({ finishReason: 'stop' });
    });
  });
});

describe('a turn the provider blocked before any content, declined in our words', () => {
  const persistable = {
    ...processed,
    requestId: 'request-declined-fixture',
    conversationId: '0190a000-0000-7000-8000-000000000027',
    assistantMessageId: '0190a000-0000-7000-8000-000000000028',
    conversationIsTemporary: false,
  } as ProcessedRequest;

  async function* declinedGenerator(): AsyncGenerator<Uint8Array> {
    const encoder = new TextEncoder();
    yield encoder.encode(
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: SAFETY_DECLINED_ANSWER } }] })}\n\n`,
    );
    yield encoder.encode('data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n');
    yield encoder.encode(
      `data: ${JSON.stringify({
        choices: [
          {
            index: 0,
            delta: {
              x_agent_event: {
                schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
                sessionId: 'conversation-1',
                turnId: 'turn-declined',
                sequence: 0,
                emittedAtMs: 1_752_780_000_000,
                event: { type: 'stop', reason: 'refusal' },
              },
            },
          },
        ],
      })}\n\n`,
    );
    yield encoder.encode('data: [DONE]\n\n');
  }

  function run(
    usage = createObservedProviderUsage(),
    target: ProcessedRequest = processed,
    onTerminal?: (outcome: string, details?: { safetyDeclined: boolean }) => Promise<void>,
    marked = true,
  ) {
    return readAll(
      buildManagedAgentStream({
        generator: declinedGenerator(),
        processed: target,
        usage,
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        userId: 'user-fixture',
        safetyDeclined: () => marked,
        ...(onTerminal ? { onTerminal } : {}),
      }),
    );
  }

  async function settleForReal(input: unknown): Promise<Record<string, unknown> | undefined> {
    const actual = await vi.importActual<ScanModule0>(
      '@/lib/services/managed-usage-accounting-service',
    );
    const requests = await import('@/lib/services/managed-usage-request-service');
    const record = vi.mocked(requests.finalizeManagedUsageRequest);
    record.mockClear();
    await actual.finalizeObservedManagedUsage(input as never);
    return record.mock.calls[0]?.[0] as Record<string, unknown> | undefined;
  }

  it('releases the hold when the provider reported no usage, and reads as a finished turn', async () => {
    finalize.mockClear();
    delivered.mockClear();
    const onTerminal = vi.fn(async () => undefined);
    const output = await run(createObservedProviderUsage(), processed, onTerminal);

    expect(output).not.toContain('x_stream_error');
    expect(onTerminal).toHaveBeenCalledExactlyOnceWith('completed', { safetyDeclined: true });
    expect(delivered).not.toHaveBeenCalled();
    const input = finalize.mock.calls[0]?.[0];
    expect(input).toMatchObject({
      reason: 'tool_loop_completed_safety_declined',
      cancelled: true,
      attempt: { outcome: 'failed', errorClass: 'content_blocked' },
    });
    expect(await settleForReal(input)).toMatchObject({
      outcome: 'failed',
      actualCostMicrousd: 0,
      usage: expect.objectContaining({ accounting: 'released_no_observed_provider_usage' }),
    });
  });

  it('bills the usage the provider reported, as a block always was', async () => {
    finalize.mockClear();
    const usage = createObservedProviderUsage();
    accumulateObservedProviderUsage(usage, { inputTokens: 120, outputTokens: 0 });
    await run(usage);

    const input = finalize.mock.calls[0]?.[0];
    expect(input).toMatchObject({
      cancelled: true,
      usage: expect.objectContaining({ providerCalls: 1 }),
    });
    expect(await settleForReal(input)).toMatchObject({
      outcome: 'completed',
      usage: expect.objectContaining({ accounting: 'observed_provider_usage', inputTokens: 120 }),
    });
  });

  it('settles Free at the reported cost, nothing when there was none', async () => {
    settleFreeTrialRequest.mockClear();
    await run(createObservedProviderUsage(), {
      ...processed,
      managedUsage: undefined,
      freeTrial: { kind: 'free_trial', userId: 'free-user', requestId: 'free-declined' },
    } as ProcessedRequest);

    expect(settleFreeTrialRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failed',
        attempt: { outcome: 'failed', errorClass: 'content_blocked' },
        cost: expect.objectContaining({ tokenMicrousd: 0, toolMicrousd: 0 }),
      }),
    );
  });

  it('records no ad facts for the declined sentence, where an ordinary answer records them', async () => {
    persistCalls.mockClear();
    const journal = (runId: string) => ({
      runJournal: { db: processed.managedUsage!.db, userId: 'user-fixture', runId },
    });
    await readAll(
      buildManagedAgentStream({
        generator: completedGenerator(),
        processed: persistable,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        userId: 'user-fixture',
        ...journal('0190a000-0000-7000-8000-000000000031'),
      }),
    );
    expect(persistCalls.mock.calls.at(-1)?.[0]).toMatchObject({ recordAdTurnFacts: 'managed' });

    persistCalls.mockClear();
    await readAll(
      buildManagedAgentStream({
        generator: declinedGenerator(),
        processed: persistable,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        userId: 'user-fixture',
        safetyDeclined: () => true,
        ...journal('0190a000-0000-7000-8000-000000000032'),
      }),
    );
    const saved = persistCalls.mock.calls.at(-1)?.[0] as Record<string, unknown> | undefined;
    expect(saved).toMatchObject({ snapshot: expect.objectContaining({ truncated: false }) });
    expect(saved).not.toHaveProperty('recordAdTurnFacts');
  });

  // A continued leg follows text already shown, so the loop ends a block there
  // on the refusal finish (the "stopped" line), never as the declined sentence,
  // and still marks it declined. It settles as a block like a first leg: the
  // hold is released with no reported usage, nothing is marked delivered, no
  // auto-memory runs, and its facts are saved so the earlier row turns
  // ineligible.
  async function* stoppedContinuation(): AsyncGenerator<Uint8Array> {
    const encoder = new TextEncoder();
    yield encoder.encode(
      'data: {"choices":[{"index":0,"delta":{},"finish_reason":"refusal"}]}\n\n',
    );
    yield encoder.encode(
      `data: ${JSON.stringify({
        choices: [
          {
            index: 0,
            delta: {
              x_agent_event: {
                schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
                sessionId: 'conversation-1',
                turnId: 'turn-stopped-continuation',
                sequence: 0,
                emittedAtMs: 1_752_780_000_000,
                event: { type: 'stop', reason: 'refusal' },
              },
            },
          },
        ],
      })}\n\n`,
    );
    yield encoder.encode('data: [DONE]\n\n');
  }

  it.each([
    [
      'a resumed run',
      persistable,
      {
        persistsRunContinuation: true,
        runJournal: {
          db: processed.managedUsage!.db,
          userId: 'user-fixture',
          runId: '0190a000-0000-7000-8000-000000000034',
        },
      },
    ],
    [
      "the person's Continue",
      {
        ...persistable,
        assistantContinuationSeed: 'The plan starts',
        chatRequest: {
          model: 'claude-test',
          messages: [
            { role: 'user', content: 'Write the plan.' },
            { role: 'assistant', content: 'The plan starts' },
          ],
        },
      } as unknown as ProcessedRequest,
      {},
    ],
  ])(
    'settles a block on %s before any text as a block, never charging the hold',
    async (_leg, target, extra) => {
      finalize.mockClear();
      delivered.mockClear();
      persistCalls.mockClear();
      // Only a resumed run reads its journal; a Continue carries its seed.
      if ('runJournal' in extra) {
        readCloudAgentRunAssistantText.mockResolvedValueOnce({
          text: 'The plan starts',
          lastSequence: 3,
          interactiveCards: [],
        });
      }
      const onTerminal = vi.fn(async () => undefined);
      const output = await readAll(
        buildManagedAgentStream({
          generator: stoppedContinuation(),
          processed: target,
          usage: createObservedProviderUsage(),
          completionReason: 'tool_loop_completed',
          cancellationReason: 'client_cancelled_tool_loop',
          userId: 'user-fixture',
          safetyDeclined: () => true,
          onTerminal,
          ...extra,
        }),
      );

      expect(output).not.toContain(SAFETY_DECLINED_ANSWER);
      const input = finalize.mock.calls[0]?.[0];
      expect(input).toMatchObject({
        reason: 'tool_loop_completed_safety_declined',
        cancelled: true,
        attempt: { outcome: 'failed', errorClass: 'content_blocked' },
      });
      expect(await settleForReal(input)).toMatchObject({
        outcome: 'failed',
        actualCostMicrousd: 0,
        usage: expect.objectContaining({ accounting: 'released_no_observed_provider_usage' }),
      });
      expect(delivered).not.toHaveBeenCalled();
      expect(onTerminal).toHaveBeenCalledExactlyOnceWith('completed', { safetyDeclined: true });
      expect(persistCalls.mock.calls.at(-1)?.[0]).toMatchObject({
        recordAdTurnFacts: 'managed',
        continuationLeg: true,
        snapshot: expect.objectContaining({ finishReason: 'refusal', truncated: false }),
      });
      // The earlier text stays the answer with its "stopped" line; the row is
      // never marked as a failed, empty turn with Retry.
      const saved = persistCalls.mock.calls.at(-1)?.[0] as { snapshot: Record<string, unknown> };
      expect(saved.snapshot).not.toHaveProperty('streamError');
    },
  );

  it('settles the same wire ending as an ordinary answer when the loop did not decline it', async () => {
    finalize.mockClear();
    const onTerminal = vi.fn(async () => undefined);
    await run(createObservedProviderUsage(), processed, onTerminal, false);

    expect(finalize.mock.calls[0]?.[0]).toMatchObject({ reason: 'tool_loop_completed' });
    expect(onTerminal).toHaveBeenCalledExactlyOnceWith('completed');
  });

  // As HEAD: a reply the safety layer stopped after some text is marked
  // delivered (the reader kept that text) and records no ad facts.
  it('keeps a reply stopped after some text out of ad facts, and marks it delivered as before', async () => {
    delivered.mockClear();
    persistCalls.mockClear();
    await readAll(
      buildManagedAgentStream({
        generator: canonicalTerminalGenerator([{ type: 'stop', reason: 'refusal' }]),
        processed: persistable,
        usage: createObservedProviderUsage(),
        completionReason: 'tool_loop_completed',
        cancellationReason: 'client_cancelled_tool_loop',
        userId: 'user-fixture',
        runJournal: {
          db: processed.managedUsage!.db,
          userId: 'user-fixture',
          runId: '0190a000-0000-7000-8000-000000000033',
        },
      }),
    );

    expect(delivered).toHaveBeenCalledOnce();
    const saved = persistCalls.mock.calls.at(-1)?.[0] as Record<string, unknown> | undefined;
    expect(saved).toMatchObject({
      snapshot: expect.objectContaining({ content: 'Partial answer' }),
    });
    expect(saved).not.toHaveProperty('recordAdTurnFacts');
  });
});
