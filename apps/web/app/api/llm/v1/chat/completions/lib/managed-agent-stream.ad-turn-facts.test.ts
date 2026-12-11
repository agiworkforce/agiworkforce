import { beforeEach, describe, expect, it, vi } from 'vitest';

type AccountingModule = typeof import('@/lib/services/managed-usage-accounting-service');
type UsageRequestModule = typeof import('@/lib/services/managed-usage-request-service');
type PersistenceModule = typeof import('./assistant-turn-persistence');

const mocks = vi.hoisted(() => ({
  persist: vi.fn(async (_params: unknown) => undefined),
}));

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
type AssistantTurnPersistenceModule = typeof import('./assistant-turn-persistence');
vi.mock('./assistant-turn-persistence', async (importOriginal) => ({
  ...(await importOriginal<PersistenceModule>()),
  canPersistAssistantTurn: () => true,
  persistAssistantTurn: (params: unknown) => mocks.persist(params),
  patchAssistantTurnSourceUrls: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/managed-usage-accounting-service', async (importOriginal) => ({
  ...(await importOriginal<AccountingModule>()),
  finalizeObservedManagedUsage: vi.fn(async () => ({
    requestStatus: 'completed' as const,
    operationResult: 'finalized' as const,
    settlementStatus: 'succeeded' as const,
    actualCostCents: 1,
  })),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<UsageRequestModule>()),
  usageCreditsEnabled: vi.fn(async () => false),
  markManagedUsageClientDelivered: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<AssistantTurnPersistenceModule>()),
  APPROVAL_CHECKPOINT_TTL_HOURS: 24,
  appendCloudAgentEvents: vi.fn(
    async (_db: unknown, input: { envelopes: readonly { event: { state?: string } }[] }) => ({
      state: input.envelopes.at(-1)?.event.state ?? 'running',
    }),
  ),
  transitionCloudAgentRun: vi.fn(async (_db: unknown, input: { state: string }) => ({
    state: input.state,
  })),
  recordCloudAgentRunSettledUsage: vi.fn(async () => null),
  readCloudAgentRunAssistantText: vi.fn(async () => ({
    text: '',
    lastSequence: -1,
    interactiveCards: [],
  })),
}));

import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';

import { createObservedProviderUsage } from '@/lib/services/managed-usage-accounting-service';

import { buildManagedAgentStream } from './managed-agent-stream';
import type { ProcessedRequest } from './request-processor';

const processed = {
  provider: 'anthropic',
  chatRequest: { model: 'fixture-model' },
  requestId: 'request-managed-facts',
  conversationId: '0190a000-0000-7000-8000-00000000000b',
  assistantMessageId: '0190a000-0000-7000-8000-00000000000c',
  conversationIsTemporary: false,
  managedUsage: {
    db: { query: vi.fn() },
    userId: 'user-1',
    idempotencyKey: 'agi.chat.web.send.message-1',
    requestHash: 'hash-1',
    leaseToken: 'lease-1',
    estimatedCostCents: 1,
  },
} as unknown as ProcessedRequest;

const encoder = new TextEncoder();

async function* answered(): AsyncGenerator<Uint8Array> {
  yield encoder.encode('data: {"choices":[{"delta":{"content":"Paris."}}]}\n\n');
  yield encoder.encode('data: [DONE]\n\n');
}

async function* pausedFor(
  state: 'awaiting_approval' | 'awaiting_input',
): AsyncGenerator<Uint8Array> {
  yield encoder.encode('data: {"choices":[{"delta":{"content":"Let me check."}}]}\n\n');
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
              event: { type: 'task-state-changed', taskId: 'turn-1', state, summary: 'Paused' },
            },
          },
          index: 0,
        },
      ],
    })}\n\n`,
  );
  yield encoder.encode('data: [DONE]\n\n');
}

async function drain(stream: ReadableStream<Uint8Array>): Promise<void> {
  const reader = stream.getReader();
  while (!(await reader.read()).done) {
    /* read to the end */
  }
}

async function persistedWith(
  generator: AsyncGenerator<Uint8Array>,
  overrides: {
    persistsRunContinuation?: boolean;
    journal?: boolean;
    processed?: ProcessedRequest;
  } = {},
): Promise<Record<string, unknown>> {
  await drain(
    buildManagedAgentStream({
      generator,
      processed: overrides.processed ?? processed,
      usage: createObservedProviderUsage(),
      userId: 'user-1',
      completionReason: 'tool_loop_completed',
      cancellationReason: 'client_cancelled_tool_loop',
      ...(overrides.journal === false
        ? {}
        : {
            runJournal: {
              db: processed.managedUsage!.db,
              userId: 'user-1',
              runId: '0190a000-0000-7000-8000-000000000001',
            },
          }),
      ...(overrides.persistsRunContinuation ? { persistsRunContinuation: true } : {}),
    }),
  );
  expect(mocks.persist).toHaveBeenCalledTimes(1);
  return mocks.persist.mock.calls[0]![0] as Record<string, unknown>;
}

beforeEach(() => vi.clearAllMocks());

describe('the managed agent stream and the ads turn facts', () => {
  it('asks for a facts row when the turn settled with nothing pending', async () => {
    const params = await persistedWith(answered());

    expect(params['recordAdTurnFacts']).toBe('managed');
    expect(params['continuationLeg']).toBe(false);
  });

  it.each(['awaiting_approval', 'awaiting_input'] as const)(
    'asks for none when the turn paused %s, since what the resumed leg runs is not seen here',
    async (state) => {
      const params = await persistedWith(pausedFor(state));

      expect(params).not.toHaveProperty('recordAdTurnFacts');
    },
  );

  it.each([
    ['settled', answered],
    ['paused', () => pausedFor('awaiting_approval')],
  ] as const)(
    'asks for a row marked as a continuation on a resumed leg that %s',
    async (_label, generator) => {
      const params = await persistedWith(generator(), { persistsRunContinuation: true });

      expect(params).toMatchObject({ recordAdTurnFacts: 'managed', continuationLeg: true });
    },
  );

  it('asks for a row marked as a continuation when the person pressed Continue, even if it paused', async () => {
    const continued = {
      ...processed,
      requestId: 'agi.chat.web.continue.operation-2',
    } as ProcessedRequest;

    const params = await persistedWith(pausedFor('awaiting_input'), { processed: continued });

    expect(params).toMatchObject({ recordAdTurnFacts: 'managed', continuationLeg: true });
  });

  it('asks for none when no run journal shows the turn settled', async () => {
    const params = await persistedWith(answered(), { journal: false });

    expect(params).not.toHaveProperty('recordAdTurnFacts');
  });
});
