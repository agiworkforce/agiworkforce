import type Anthropic from '@anthropic-ai/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import type { FlagDefinition } from '@/lib/feature-flags/flag-definition';

type NextServerModule = typeof import('next/server');
type ManagedUsageModule = typeof import('@/lib/services/managed-usage-request-service');

/**
 * The single-request stream path never enters the tool loop, so whether a tool
 * ran in its answer is read from the provider stream itself. Real Anthropic
 * events go through the adapter and the stream transform here, because the
 * snapshot alone keeps no trace of a provider-run page fetch or of an inline
 * clarify card.
 */
const mocks = vi.hoisted(() => ({
  calls: [] as Array<{ sql: string; params: unknown[] }>,
  definitions: vi.fn(async (): Promise<unknown[]> => []),
  afterTasks: [] as Array<() => unknown>,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => {
  const pool = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      mocks.calls.push({ sql, params });
      if (/select active_leaf_message_id/.test(sql)) return [{ active_leaf_message_id: null }];
      if (/insert into public\.ad_turn_facts/.test(sql)) return [{ message_id: params[0] }];
      return [];
    }),
    execute: vi.fn(async (sql: string, params: unknown[] = []) => {
      mocks.calls.push({ sql, params });
      return /insert into web_messages/.test(sql) ? 1 : 0;
    }),
    transaction: (run: (tx: unknown) => Promise<unknown>) => run(pool),
  };
  return { getNeonDb: () => pool };
});
type FlagStoreModule = typeof import('@/lib/feature-flags/flag-store');
vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  getActiveFlagDefinitions: mocks.definitions,
  getSubjectOverrides: vi.fn(async () => []),
}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: vi.fn((task: () => unknown) => {
    mocks.afterTasks.push(task);
  }),
}));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
type LlmCostCalculatorModule = typeof import('@/lib/services/llm-cost-calculator');
vi.mock('@/lib/services/llm-cost-calculator', async (importOriginal) => ({
  ...(await importOriginal<LlmCostCalculatorModule>()),
  LLMCostCalculator: {
    calculateListCost: vi.fn(() => null),
    calculateListCostMicrousd: vi.fn(() => null),
    estimateListCost: vi.fn(() => null),
    estimateListCostMicrousd: vi.fn(() => null),
    calculateCost: vi.fn(() => 0),
    calculateCostMicrousd: vi.fn(() => 0),
  },
  isCacheTokensDisjointFromInput: vi.fn(() => false),
  normalizeProviderId: (provider: string | null | undefined) =>
    typeof provider === 'string' ? provider.toLowerCase() : null,
  resolveCacheRates: vi.fn(() => ({ read: 0, write5m: 0, write1h: 0 })),
}));
type CostTrackerModule = typeof import('@/lib/cost-tracker');
vi.mock('@/lib/cost-tracker', async (importOriginal) => ({
  ...(await importOriginal<CostTrackerModule>()),
  toOtelAttributes: vi.fn(() => ({})),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ManagedUsageModule>()),
  finalizeManagedUsageRequest: vi.fn(() => Promise.resolve()),
  markManagedUsageClientDelivered: vi.fn(() => Promise.resolve()),
}));

import { translateAnthropicStream } from '@agiworkforce/providers-anthropic';
import { INTERACTIVE_CARD_DELTA_KEY, listCanonicalModels } from '@agiworkforce/types';

import { ADS_FLAG_KEYS, adsFlagDefinition } from '@/lib/ads/flags';
import { CLARIFY_TOOL_NAME } from '@/lib/services/clarify-tool-service';

import type { ProcessedRequest } from '../lib/request-processor';
import { buildAdapterStreamResponse } from '../lib/stream-transform';

const USER_ID = 'user_ads_stream_tools';
const MESSAGE_ID = '33333333-3333-4333-8333-333333333333';
/** A catalog Anthropic model that calls tools, as the request-scoped stream serves it. */
const MODEL = listCanonicalModels().find(
  (model) => model.provider === 'anthropic' && model.capabilities?.tools === true,
)!.id;

const SUBJECT: FlagSubject = {
  userId: USER_ID,
  workspaceId: null,
  role: null,
  plan: 'free',
  region: null,
  country: null,
  surface: 'web',
  clientVersion: null,
};
const SERVING_ON: FlagDefinition = {
  ...adsFlagDefinition(ADS_FLAG_KEYS.serving),
  defaultVariant: 'on',
  version: 1,
  archivedAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const PROVIDER_HOUSE_ON: FlagDefinition = {
  ...SERVING_ON,
  ...adsFlagDefinition(ADS_FLAG_KEYS.providerHouse),
  defaultVariant: 'on',
};

const CLARIFY_TOOL = { type: 'function', function: { name: CLARIFY_TOOL_NAME, parameters: {} } };
/** What the processor attaches for a Claude turn the loop does not take: native search and fetch. */
const NATIVE_TOOLS = [
  { type: 'web_search_20260209', name: 'web_search', allowed_callers: ['direct'], max_uses: 3 },
  { type: 'web_fetch_20260209', name: 'web_fetch', allowed_callers: ['direct'] },
];

function processed(options: { clarify?: boolean } = {}): ProcessedRequest {
  const tools = options.clarify ? [CLARIFY_TOOL, ...NATIVE_TOOLS] : NATIVE_TOOLS;
  return {
    requestId: 'req-ads-stream-tools',
    chatSurface: 'web',
    killSwitchSubject: SUBJECT,
    organizationId: null,
    conversationId: '22222222-2222-4222-8222-222222222222',
    conversationIsTemporary: false,
    assistantMessageId: MESSAGE_ID,
    subscriptionTier: 'free',
    resolvedTaskType: 'general',
    workModeResolution: {
      requested: undefined,
      resolved: undefined,
      autoPromoted: false,
      withheld: null,
    },
    researchMode: false,
    googleUserData: false,
    healthSpaceProjectId: null,
    turnAttachments: [],
    memoryInContext: false,
    zeroDataRetentionOnly: false,
    chatRequest: {
      model: MODEL,
      messages: [{ role: 'user', content: 'Which editor should a beginner pick?' }],
      stream: true,
      ...(options.clarify
        ? { tools: [CLARIFY_TOOL], x_interactive_cards: { supported: ['clarify.v1'] } }
        : {}),
    },
    llmRequest: { model: MODEL, messages: [], max_tokens: 1024, stream: true, tools },
    requestedModel: MODEL,
    provider: 'anthropic',
    estimatedCostCents: 0,
    quotaWarningHeader: null,
    quotaFeature: 'standard',
    isFlagshipRequest: false,
    usedFallback: false,
    classifierConfidence: 0.9,
    resolvedSlot: null,
    indicResult: { isIndic: false, dominantScript: null, indicRatio: 0 },
    originalModel: MODEL,
    fallbackReason: undefined,
    managedUsage: {
      db: {},
      userId: USER_ID,
      idempotencyKey: 'agi.chat.web.send.ads-stream-tools',
      requestHash: 'a'.repeat(64),
      leaseToken: 'lease-ads-stream-tools',
      estimatedCostCents: 0,
    },
  } as unknown as ProcessedRequest;
}

const MESSAGE_START = { type: 'message_start', message: { usage: { input_tokens: 12 } } };
const TEXT_BLOCK = [
  { type: 'content_block_start', index: 0, content_block: { type: 'text' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'VS Code.' } },
  { type: 'content_block_stop', index: 0 },
];

function closing(stopReason: string, serverToolUse?: Record<string, number>): unknown[] {
  return [
    {
      type: 'message_delta',
      delta: { stop_reason: stopReason },
      usage: { output_tokens: 6, ...(serverToolUse ? { server_tool_use: serverToolUse } : {}) },
    },
    { type: 'message_stop' },
  ];
}

const STREAMS = {
  plain: [MESSAGE_START, ...TEXT_BLOCK, ...closing('end_turn')],
  // A provider-run page fetch: its result becomes no source, citation or file.
  fetch: [
    MESSAGE_START,
    {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_fetch', input: {} },
    },
    { type: 'content_block_stop', index: 0 },
    {
      type: 'content_block_start',
      index: 1,
      content_block: {
        type: 'web_fetch_tool_result',
        tool_use_id: 'srvtoolu_1',
        content: { type: 'web_fetch_tool_result_error', error_code: 'url_not_accessible' },
      },
    },
    { type: 'content_block_stop', index: 1 },
    ...TEXT_BLOCK.map((event) => ({ ...event, index: 2 })),
    ...closing('end_turn', { web_fetch_requests: 1 }),
  ],
  // A long server tool the provider paused in, to be resumed by another request.
  paused: [
    MESSAGE_START,
    {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'server_tool_use', id: 'srvtoolu_2', name: 'web_search', input: {} },
    },
    { type: 'content_block_stop', index: 0 },
    ...closing('pause_turn'),
  ],
  clarify: [
    MESSAGE_START,
    {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'tool_use', id: 'toolu_1', name: CLARIFY_TOOL_NAME, input: {} },
    },
    {
      type: 'content_block_delta',
      index: 0,
      delta: {
        type: 'input_json_delta',
        partial_json: JSON.stringify({
          prompt: 'Two things change the answer here.',
          questions: [
            {
              header: 'Focus',
              question: 'What will you build first?',
              options: [{ label: 'Websites' }, { label: 'Data scripts' }],
            },
          ],
        }),
      },
    },
    { type: 'content_block_stop', index: 0 },
    ...closing('tool_use'),
  ],
  // A block type this adapter has no reading for: it may be a tool.
  unread: [
    MESSAGE_START,
    {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'mcp_tool_use', id: 'mcptoolu_1', name: 'lookup', server_name: 'x' },
    },
    { type: 'content_block_stop', index: 0 },
    ...TEXT_BLOCK.map((event) => ({ ...event, index: 1 })),
    ...closing('end_turn'),
  ],
} as const;

async function* events(
  list: readonly unknown[],
  throwAfter?: number,
): AsyncIterable<Anthropic.MessageStreamEvent> {
  let index = 0;
  for (const event of list) {
    if (throwAfter !== undefined && index === throwAfter) throw new Error('socket closed');
    index += 1;
    yield event as Anthropic.MessageStreamEvent;
  }
}

let lastBody = '';

async function answer(
  stream: keyof typeof STREAMS,
  options: { clarify?: boolean; throwAfter?: number } = {},
): Promise<Record<string, unknown>> {
  const response = await buildAdapterStreamResponse(
    new Request('https://example.com/api/llm/v1/chat/completions', { method: 'POST' }) as never,
    translateAnthropicStream(events(STREAMS[stream], options.throwAfter)),
    processed(options),
    USER_ID,
    Date.UTC(2026, 11, 8, 12),
  );
  lastBody = await (response as unknown as Response).text().catch(() => '');
  await Promise.all(mocks.afterTasks.splice(0).map((task) => task()));
  const inserts = mocks.calls.filter((call) => /insert into public\.ad_turn_facts/.test(call.sql));
  expect(inserts).toHaveLength(1);
  const [insert] = inserts;
  const columns =
    /\(([^)]+)\)\s+values/
      .exec(insert!.sql)?.[1]
      ?.split(',')
      .map((name) => name.trim()) ?? [];
  return Object.fromEntries(columns.map((name, index) => [name, insert!.params[index]]));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 8, 12), toFake: ['Date'] });
  mocks.calls.length = 0;
  mocks.afterTasks.length = 0;
  mocks.definitions.mockImplementation(async () => [SERVING_ON, PROVIDER_HOUSE_ON]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('tool use on the request-scoped stream, read from the provider stream', () => {
  it('records no tool for an answer offered native search and fetch that read to its stop with none run', async () => {
    expect(await answer('plain')).toMatchObject({ tool_used: false, sources_cited: false });
  });

  it('records a provider-run page fetch that left nothing in the snapshot as a tool used', async () => {
    expect(await answer('fetch')).toMatchObject({ tool_used: true, sources_cited: false });
  });

  it('records a turn the provider paused inside a server tool as a tool used', async () => {
    expect(await answer('paused')).toMatchObject({ tool_used: true });
  });

  it('records an inline clarify card as a tool used, though the stream shows it as a card', async () => {
    expect(await answer('clarify', { clarify: true })).toMatchObject({ tool_used: true });
    expect(lastBody).toContain(INTERACTIVE_CARD_DELTA_KEY);
    expect(lastBody).not.toContain('"finish_reason":"tool_calls"');
  });

  it('leaves tool use unestablished when the stream carried a block it could not read', async () => {
    expect(await answer('unread')).toMatchObject({ tool_used: null, sources_cited: false });
  });

  it('leaves tool use and sources unestablished when the provider stream threw before its stop', async () => {
    expect(await answer('plain', { throwAfter: 3 })).toMatchObject({
      tool_used: null,
      sources_cited: null,
    });
  });
});
