import type Anthropic from '@anthropic-ai/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import type { FlagDefinition } from '@/lib/feature-flags/flag-definition';

type NextServerModule = typeof import('next/server');
type ManagedUsageModule = typeof import('@/lib/services/managed-usage-request-service');

/**
 * README section 1: the chat response is the same bytes, headers included,
 * whether the ads switch is absent or on, and whatever the recorder does.
 */
const mocks = vi.hoisted(() => ({
  calls: [] as Array<{ sql: string; params: unknown[] }>,
  failFactsInsert: false,
  definitions: vi.fn(async (): Promise<unknown[]> => []),
  afterTasks: [] as Array<() => unknown>,
  afterThrows: false,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => {
  const pool = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      mocks.calls.push({ sql, params });
      if (/ad_turn_facts/.test(sql) && mocks.failFactsInsert) throw new Error('insert refused');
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
type ServerModule = typeof import('next/server');
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: vi.fn((task: () => unknown) => {
    if (mocks.afterThrows) throw new Error('`after` was called outside a request scope');
    mocks.afterTasks.push(task);
  }),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ServerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
type CorsModule = typeof import('@/lib/cors');
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  getCorsHeaders: vi.fn(() => ({ 'Access-Control-Allow-Origin': 'https://example.com' })),
  getSecurityHeaders: vi.fn(() => ({ 'X-Content-Type-Options': 'nosniff' })),
}));
type SecureRandomModule = typeof import('@/lib/secure-random');
vi.mock('@/lib/secure-random', async (importOriginal) => ({
  ...(await importOriginal<SecureRandomModule>()),
  secureToken: vi.fn(() => 'FIXEDTOKEN'),
  secureRandomFloat: vi.fn(() => 0.5),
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

import { ADS_FLAG_KEYS, adsFlagDefinition } from '@/lib/ads/flags';

import { buildNonStreamResponse } from '../lib/response-builder';
import type { ProcessedRequest } from '../lib/request-processor';
import { buildAdapterStreamResponse } from '../lib/stream-transform';

const USER_ID = 'user_ads_parity';
const MESSAGE_ID = '33333333-3333-4333-8333-333333333333';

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
/** The house provider's own switch, which the recorder also requires before it writes. */
const PROVIDER_HOUSE_ON: FlagDefinition = {
  ...SERVING_ON,
  ...adsFlagDefinition(ADS_FLAG_KEYS.providerHouse),
  defaultVariant: 'on',
};

function processed(stream: boolean): ProcessedRequest {
  return {
    requestId: 'req-ads-parity',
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
    chatRequest: { model: 'fixture-model', messages: [{ role: 'user', content: 'Hi' }], stream },
    llmRequest: { model: 'fixture-model', messages: [], max_tokens: 1024, stream },
    requestedModel: 'fixture-model',
    provider: 'anthropic',
    estimatedCostCents: 0,
    quotaWarningHeader: null,
    quotaFeature: 'standard',
    isFlagshipRequest: false,
    usedFallback: false,
    classifierConfidence: 0.9,
    resolvedSlot: null,
    indicResult: { isIndic: false, dominantScript: null, indicRatio: 0 },
    originalModel: 'fixture-model',
    fallbackReason: undefined,
    managedUsage: {
      db: {},
      userId: USER_ID,
      idempotencyKey: 'agi.chat.web.send.ads-parity',
      requestHash: 'a'.repeat(64),
      leaseToken: 'lease-ads-parity',
      estimatedCostCents: 0,
    },
  } as unknown as ProcessedRequest;
}

function request(): Request {
  return new Request('https://example.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
}

async function* anthropicEvents(): AsyncIterable<Anthropic.MessageStreamEvent> {
  const events: unknown[] = [
    { type: 'message_start', message: { usage: { input_tokens: 12 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Paris is ' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'the capital.' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 6 } },
    { type: 'message_stop' },
  ];
  for (const event of events) yield event as Anthropic.MessageStreamEvent;
}

interface Captured {
  status: number;
  headers: Array<[string, string]>;
  body: Uint8Array;
}

async function capture(response: Response): Promise<Captured> {
  return {
    status: response.status,
    headers: [...response.headers.entries()],
    body: new Uint8Array(await response.arrayBuffer()),
  };
}

const PATHS = {
  stream: () =>
    buildAdapterStreamResponse(
      request() as never,
      translateAnthropicStream(anthropicEvents()),
      processed(true),
      USER_ID,
      Date.UTC(2026, 11, 8, 12),
    ),
  json: () =>
    buildNonStreamResponse(
      request() as never,
      {
        model: 'fixture-model',
        content: 'Paris is the capital.',
        finishReason: 'stop',
        promptTokens: 12,
        completionTokens: 6,
        totalTokens: 18,
      },
      processed(false),
      USER_ID,
    ),
} as const;

type Mode = 'absent' | 'on' | 'on, the write throws' | 'on, detached and never resolving';

function arrange(mode: Mode): void {
  mocks.definitions.mockImplementation(async () =>
    mode === 'absent' ? [] : [SERVING_ON, PROVIDER_HOUSE_ON],
  );
  mocks.failFactsInsert = mode === 'on, the write throws';
  mocks.afterThrows = mode === 'on, detached and never resolving';
  if (mode === 'on, detached and never resolving') {
    mocks.definitions.mockImplementation(() => new Promise<never>(() => undefined));
  }
}

async function run(path: keyof typeof PATHS, mode: Mode): Promise<Captured> {
  arrange(mode);
  const captured = await capture((await PATHS[path]()) as unknown as Response);
  await Promise.all(mocks.afterTasks.splice(0).map((task) => task()));
  return captured;
}

function factsCalls() {
  return mocks.calls.filter((call) => /insert into public\.ad_turn_facts/.test(call.sql));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 8, 12), toFake: ['Date'] });
  mocks.calls.length = 0;
  mocks.afterTasks.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('chat responses are byte for byte unchanged by the ads switch', () => {
  it.each(['stream', 'json'] as const)(
    'the %s fixture writes no facts row with the switch absent',
    async (path) => {
      await run(path, 'absent');

      expect(mocks.calls.some((call) => /insert into web_messages/.test(call.sql))).toBe(true);
      expect(factsCalls()).toHaveLength(0);
    },
  );

  it.each(['stream', 'json'] as const)(
    'the %s fixture writes exactly one facts row with the switch on, and nothing in the response',
    async (path) => {
      const absent = await run(path, 'absent');
      mocks.calls.length = 0;
      const on = await run(path, 'on');

      expect(factsCalls()).toHaveLength(1);
      expect(on.status).toBe(absent.status);
      expect(on.headers).toEqual(absent.headers);
      expect(Buffer.from(on.body).equals(Buffer.from(absent.body))).toBe(true);
      expect(absent.body.length).toBeGreaterThan(0);
      const text = new TextDecoder().decode(on.body);
      expect(text).not.toMatch(/\bads?\b|sponsor/i);
      expect(on.headers.map(([name]) => name).join(' ')).not.toMatch(/\bads?\b|sponsor/i);
    },
  );

  it.each([
    ['stream', 'on, the write throws'],
    ['json', 'on, the write throws'],
    ['stream', 'on, detached and never resolving'],
    ['json', 'on, detached and never resolving'],
  ] as const)('the %s fixture is unchanged when the recorder is %s', async (path, mode) => {
    const absent = await run(path, 'absent');
    mocks.calls.length = 0;
    const hostile = await run(path, mode);

    expect(mocks.calls.some((call) => /ad_turn_facts/.test(call.sql))).toBe(
      mode === 'on, the write throws',
    );
    expect(factsCalls()).toHaveLength(0);
    expect(hostile.status).toBe(absent.status);
    expect(hostile.headers).toEqual(absent.headers);
    expect(Buffer.from(hostile.body).equals(Buffer.from(absent.body))).toBe(true);
  });
});
