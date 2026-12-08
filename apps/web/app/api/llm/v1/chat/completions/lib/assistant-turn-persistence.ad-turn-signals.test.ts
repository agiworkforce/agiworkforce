import { CONTINUE_GENERATION_INSTRUCTION } from '@agiworkforce/unified-chat/continue-generation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AdTurnFactsInput } from '@/lib/ads';

/**
 * The three facts the chat side owes the recorder beyond the turn's own kind:
 * whether this save continues an answer saved earlier, which provider served
 * it, and whether the request carried the opt-out signal. These tests read the
 * facts object handed to the recorder, so they hold whatever row it writes.
 */
const mocks = vi.hoisted(() => ({
  scheduled: [] as AdTurnFactsInput[],
}));

vi.mock('@/lib/ads', () => ({
  scheduleAdTurnFacts: (input: AdTurnFactsInput) => {
    mocks.scheduled.push(input);
  },
}));
vi.mock('@/lib/server/neon-db', () => {
  const pool = {
    query: vi.fn(async (sql: string) =>
      /select active_leaf_message_id/.test(sql) ? [{ active_leaf_message_id: null }] : [],
    ),
    execute: vi.fn(async (sql: string) => (/insert into web_messages/.test(sql) ? 1 : 0)),
    transaction: (run: (tx: unknown) => Promise<unknown>) => run(pool),
  };
  return { getNeonDb: () => pool };
});
vi.mock(
  '@/app/api/chat/conversations/[id]/messages/lib/index-artifacts',
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    scheduleArtifactIndexing: vi.fn(),
  }),
);

import { listCanonicalModels } from '@agiworkforce/types';

import {
  continuesSavedAnswer,
  persistAssistantTurn,
  type AdTurnFactsPath,
  type AssistantTurnSnapshot,
  type StreamAdTurnFacts,
} from './assistant-turn-persistence';
import type { ProcessedRequest } from './request-processor';

const USER_ID = 'user_ads_signals';
/** A catalog model that calls tools and does not search unasked, as the chat route serves. */
const TOOL_MODEL = listCanonicalModels().find(
  (model) => model.capabilities?.tools === true && model.capabilities.search !== true,
)!.id;
/** A provider stream read to its normal stop that showed no tool. */
const READ_STREAM: StreamAdTurnFacts = {
  path: 'stream',
  toolActivity: false,
  closedNormally: true,
};
const CONVERSATION_ID = '22222222-2222-4222-8222-222222222222';
const MESSAGE_ID = '33333333-3333-4333-8333-333333333333';

function processed(overrides: Partial<ProcessedRequest> = {}): ProcessedRequest {
  return {
    requestId: 'agi.chat.web.send.operation-1',
    chatSurface: 'web',
    killSwitchSubject: {
      userId: USER_ID,
      workspaceId: null,
      role: null,
      plan: 'free',
      region: null,
      country: null,
      surface: 'web',
      clientVersion: null,
    },
    organizationId: null,
    conversationId: CONVERSATION_ID,
    conversationIsTemporary: false,
    assistantMessageId: MESSAGE_ID,
    subscriptionTier: 'free',
    resolvedTaskType: 'general',
    researchMode: false,
    googleUserData: false,
    healthSpaceProjectId: null,
    turnAttachments: [],
    memoryInContext: false,
    zeroDataRetentionOnly: false,
    globalPrivacyControl: false,
    requestedModel: TOOL_MODEL,
    provider: 'fixture-provider',
    usedFallback: false,
    fallbackReason: undefined,
    chatRequest: {
      model: TOOL_MODEL,
      messages: [{ role: 'user', content: 'Capital of France?' }],
    },
    llmRequest: { model: TOOL_MODEL, messages: [], max_tokens: 256, tools: [] },
    ...overrides,
  } as ProcessedRequest;
}

const SNAPSHOT: AssistantTurnSnapshot = {
  content: 'Paris.',
  model: TOOL_MODEL,
  provider: 'fixture-provider',
  inputTokens: 5,
  outputTokens: 2,
  truncated: false,
  finishReason: 'stop',
};

async function facts(
  origin: ProcessedRequest,
  path: AdTurnFactsPath = READ_STREAM,
  extra: { snapshot?: Partial<AssistantTurnSnapshot>; continuationLeg?: boolean } = {},
): Promise<AdTurnFactsInput> {
  mocks.scheduled.length = 0;
  await persistAssistantTurn({
    processed: origin,
    userId: USER_ID,
    snapshot: { ...SNAPSHOT, ...extra.snapshot },
    recordAdTurnFacts: path,
    ...(extra.continuationLeg === undefined ? {} : { continuationLeg: extra.continuationLeg }),
  });
  expect(mocks.scheduled).toHaveLength(1);
  return mocks.scheduled[0]!;
}

const CONTINUE_HISTORY = [
  { role: 'user', content: 'Write a long essay.' },
  { role: 'assistant', content: 'The first half' },
  { role: 'user', content: CONTINUE_GENERATION_INSTRUCTION },
];

beforeEach(() => {
  mocks.scheduled.length = 0;
});

describe('a save that continues an earlier answer', () => {
  it('reads a first send as no continuation, with tool use and sources established', async () => {
    const input = await facts(processed());

    expect(input).toMatchObject({ continuationLeg: false, toolUsed: false, sourcesCited: false });
  });

  it.each([
    ['a Continue key', { requestId: 'agi.chat.web.continue.operation-2' }],
    ['a tool-resume key', { requestId: 'agi.chat.desktop.tool-resume.operation-3' }],
    ['an edited answer seed', { assistantContinuationSeed: 'The first half' }],
    [
      'the Continue instruction under a send key',
      { chatRequest: { model: TOOL_MODEL, messages: CONTINUE_HISTORY } },
    ],
    [
      'tool results after the last user message',
      {
        chatRequest: {
          model: TOOL_MODEL,
          messages: [
            { role: 'user', content: 'Weather?' },
            { role: 'assistant', content: '', tool_calls: [] },
            { role: 'tool', content: 'Sunny', tool_call_id: 'call-1' },
          ],
        },
      },
    ],
  ] as const)('marks %s as a continuation on every chat path', async (_label, overrides) => {
    for (const path of [READ_STREAM, 'json', 'managed'] as const) {
      const input = await facts(processed(overrides as Partial<ProcessedRequest>), path);

      // This leg's evidence shows use but never its absence: earlier legs ran elsewhere.
      expect(input).toMatchObject({
        continuationLeg: true,
        toolUsed: undefined,
        sourcesCited: undefined,
        servedProvider: undefined,
      });
    }
  });

  it('marks a resumed run leg the caller names, and still records use it saw', async () => {
    const input = await facts(
      processed(),
      { path: 'durable', toolUsed: true, sourcesCited: false },
      {
        continuationLeg: true,
      },
    );

    expect(input).toMatchObject({
      continuationLeg: true,
      toolUsed: true,
      sourcesCited: undefined,
      servedProvider: undefined,
    });
    const used = await facts(processed({ toolExecutionObserved: true }), 'managed', {
      continuationLeg: true,
    });
    expect(used).toMatchObject({ continuationLeg: true, toolUsed: true });
  });

  it('counts a request it cannot read as a continuation', () => {
    const hostile = processed();
    Object.defineProperty(hostile, 'chatRequest', {
      get() {
        throw new TypeError('unreadable');
      },
    });

    expect(continuesSavedAnswer(hostile)).toBe(true);
  });
});

describe('the provider that served the answer', () => {
  it('is the served route on a single leg with no failover and no tool', async () => {
    for (const path of [READ_STREAM, 'json', 'managed'] as const) {
      expect((await facts(processed(), path)).servedProvider).toBe('fixture-provider');
    }
  });

  it('names an OpenRouter route by its registry id, not the key it is dispatched under', async () => {
    const input = await facts(processed({ provider: 'openrouter' }), READ_STREAM, {
      snapshot: { provider: 'openrouter' },
    });

    expect(input.servedProvider).toBe('open_router');
  });

  it('is unknown after a failover on the stream and JSON paths, whose attempt counts it', async () => {
    const attempt = processed({
      provider: 'second-provider',
      retries: 1,
      usedFallback: true,
      fallbackReason: 'managed_failover',
    });
    for (const path of [READ_STREAM, 'json'] as const) {
      const input = await facts(attempt, path, { snapshot: { provider: 'second-provider' } });
      expect(input.servedProvider).toBeUndefined();
    }
  });

  it('is unknown when the tool loop or the durable run rotated to another provider', async () => {
    const managed = await facts(processed(), 'managed', {
      snapshot: { provider: 'second-provider' },
    });
    const durable = await facts(
      processed(),
      { path: 'durable', toolUsed: false, sourcesCited: false },
      { snapshot: { provider: 'second-provider' } },
    );

    expect(managed.servedProvider).toBeUndefined();
    expect(durable.servedProvider).toBeUndefined();
  });

  it('is unknown when a tool ran, since a tool may call another provider', async () => {
    const input = await facts(processed({ toolExecutionObserved: true }), 'managed');

    expect(input).toMatchObject({ toolUsed: true, servedProvider: undefined });
  });
});

describe('the opt-out signal', () => {
  it.each([
    [true, true],
    [false, false],
    [undefined, undefined],
  ] as const)('passes %s from the processed request as %s', async (processedValue, expected) => {
    for (const path of [READ_STREAM, 'json', 'managed'] as const) {
      const input = await facts(processed({ globalPrivacyControl: processedValue }), path);
      expect(input.globalPrivacyControl).toBe(expected);
    }
  });
});
