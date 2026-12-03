import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  applyAnthropicPayloadPolicyToParams,
  resolveAnthropicPayloadPolicy,
} from '@agiworkforce/provider-protocol';
import { translateChatRequest } from '@agiworkforce/providers-anthropic';
import { translateChatRequestToResponses } from '@agiworkforce/providers-openai';
import {
  INTERACTIVE_CARD_REQUEST_KEY,
  KNOWN_INTERACTIVE_CARD_KINDS,
  canAccessModelForSubscriptionTier,
  listCanonicalModels,
  type ModelMetadata,
} from '@agiworkforce/types';
type LibServerRlsDbModule = typeof import('@/lib/server/rls-db');

type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule5 = typeof import('@/lib/services/turn-context-service');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  memoryPrompt: { value: null as string | null },
}));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<LibServerRlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.scopedQuery },
    userId: 'user-pro',
    organizationId: null,
  })),
}));

vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, enforceManagedContentSafetyPreference: mocks.enforceSafety };
});

vi.mock('./chat-attachment-hydration', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return { ...actual, hydrateChatAttachments: mocks.hydrate };
});

vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule2>();
  return { ...actual, loadManagedMemoryPolicy: mocks.loadPolicy };
});

vi.mock('@/lib/server/user-identity', async (importOriginal) => {
  const actual = await importOriginal<ScanModule3>();
  return { ...actual, buildCustomInstructionsPreamble: mocks.customInstructions };
});

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return { ...actual, reserveManagedUsageRequest: mocks.reserveManagedUsage };
});

vi.mock('@/lib/services/turn-context-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule5>();
  return {
    ...actual,
    resolveInteractiveTurnContext: async (
      ...args: Parameters<ScanModule5['resolveInteractiveTurnContext']>
    ) => {
      const resolved = await actual.resolveInteractiveTurnContext(...args);
      return mocks.memoryPrompt.value
        ? { ...resolved, memoryPrompt: mocks.memoryPrompt.value }
        : resolved;
    },
  };
});

import { CreditService } from '@/lib/services/credit-service';
import type { AuthGateSuccess } from './auth-gate';
import { toCanonicalChatRequest } from './canonical-request';
import { processRequest, type ProcessedRequest } from './request-processor';
import { STABLE_TURN_TOOLS_ENV } from './stable-turn-tools';

const PLAN_TIER = 'max';

function chatModel(provider: string, extra: (model: ModelMetadata) => boolean): ModelMetadata {
  const model = listCanonicalModels().find(
    (candidate) =>
      candidate.provider === provider &&
      candidate.capabilities.tools === true &&
      candidate.capabilities.streaming === true &&
      canAccessModelForSubscriptionTier(candidate.id, PLAN_TIER) &&
      extra(candidate),
  );
  if (!model) throw new Error(`The catalog has no ${provider} chat model for this test`);
  return model;
}

const FAMILIES = [
  { family: 'Claude', model: chatModel('anthropic', () => true) },
  {
    family: 'GPT',
    model: chatModel('openai', (candidate) => candidate.cachePolicy?.explicitBreakpoints === true),
  },
] as const;

const OPENAI_COMPAT = {
  supportsStore: true,
  supportsDeveloperRole: true,
  supportsReasoningEffort: true,
  supportsUsageInStreaming: true,
  maxTokensField: 'max_completion_tokens',
  thinkingFormat: 'openai',
  visibleReasoningDetailTypes: [] as string[],
  supportsStrictMode: true,
} as const;

const subscription = {
  id: 'sub-max',
  user_id: 'user-pro',
  plan_tier: PLAN_TIER,
  status: 'active' as const,
  current_period_start: new Date('2026-07-01T00:00:00Z'),
  current_period_end: new Date('2026-08-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-max',
  stripe_price_id: 'stripe-price-max',
};

function auth(): AuthGateSuccess {
  return {
    ok: true,
    userId: 'user-pro',
    token: 'session-token',
    subscription,
    boundSurface: 'web',
  };
}

type Turn = { role: 'user' | 'assistant'; content: string };

function turnRequest(key: string, model: string, messages: Turn[]): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      web_search: true,
      [INTERACTIVE_CARD_REQUEST_KEY]: {
        supported: [...KNOWN_INTERACTIVE_CARD_KINDS],
        canRespond: true,
      },
    }),
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const mock of Object.values(mocks)) {
    if (typeof mock === 'function') mock.mockReset();
  }
  mocks.memoryPrompt.value = null;
  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: true,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
      db: {},
      userId: 'user-pro',
      idempotencyKey: 'stable-turns',
      requestHash: 'hash',
      leaseToken: 'lease',
      estimatedCostCents,
    }),
  );
  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct-max',
    credits_allocated_cents: 100_000,
    credits_remaining_cents: 90_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

async function processTurn(key: string, model: string, messages: Turn[]) {
  const result = await processRequest(turnRequest(key, model, messages), auth());
  if (!result.ok) {
    throw new Error(`turn ${key} was refused: ${await result.response.text()}`);
  }
  expect(result.llmRequest.model).toBe(model);
  return result;
}

type AnthropicPayload = {
  system: Array<Record<string, unknown>>;
  tools: unknown[];
  messages: Array<{ role: string; content: unknown }>;
};

function anthropicPayload(processed: ProcessedRequest): AnthropicPayload {
  const payload = translateChatRequest(toCanonicalChatRequest(processed)) as unknown as Record<
    string,
    unknown
  >;
  applyAnthropicPayloadPolicyToParams(
    payload,
    resolveAnthropicPayloadPolicy({
      api: 'anthropic-messages',
      provider: 'anthropic',
      enableCacheControl: true,
      cacheRetention: 'long',
    }),
  );
  return payload as unknown as AnthropicPayload;
}

function openAIPayload(processed: ProcessedRequest) {
  return translateChatRequestToResponses(toCanonicalChatRequest(processed), {
    compat: OPENAI_COMPAT,
    promptCacheBreakpoints: true,
  });
}

function inputItems(processed: ProcessedRequest): unknown[] {
  const input: unknown = openAIPayload(processed).input;
  return Array.isArray(input) ? input : [];
}

function withoutMarkers(value: unknown): string {
  return JSON.stringify(value, (key, field: unknown) =>
    key === 'cache_control' || key === 'prompt_cache_breakpoint' ? undefined : field,
  );
}

function blocksOf(content: unknown): Array<Record<string, unknown>> {
  return typeof content === 'string'
    ? [{ type: 'text', text: content }]
    : (content as Array<Record<string, unknown>>);
}

/**
 * Everything one family caches ahead of the conversation: the tool list and
 * the system text up to the cache boundary. For Claude that is the system
 * block carrying the system breakpoint; for GPT, the request-level reasoning
 * and `instructions` (both render ahead of the input) and the opening
 * developer message, which carries the system breakpoint.
 */
function cachedHead(family: string, processed: ProcessedRequest): string {
  if (family === 'Claude') {
    const payload = anthropicPayload(processed);
    const stable = payload.system.find((block) => block['cache_control'] !== undefined);
    return JSON.stringify({ tools: payload.tools, system: withoutMarkers(stable) });
  }
  const payload = openAIPayload(processed);
  const opening = inputItems(processed)[0] as { role?: string } | undefined;
  expect(opening?.role).toBe('developer');
  expect(JSON.stringify(opening)).toContain('prompt_cache_breakpoint');
  return JSON.stringify({
    tools: payload.tools,
    reasoning: payload.reasoning,
    instructions: payload.instructions,
    system: withoutMarkers(opening),
  });
}

/**
 * GPT input up to the end of the latest user message, where the implicit
 * breakpoint writes the turn; the turn context and the turn's own system text
 * follow it as developer messages.
 */
function openAIInputBeforeBreakpoint(processed: ProcessedRequest): string {
  const items = inputItems(processed);
  const latestUser = items.findLastIndex((item) => (item as { role?: string }).role === 'user');
  expect(latestUser).toBeGreaterThan(0);
  expect(JSON.stringify(items.slice(latestUser + 1))).toContain('<turn_context>');
  expect(JSON.stringify(items[latestUser])).not.toContain('<turn_context>');
  return withoutMarkers(items.slice(0, latestUser + 1));
}

const WEATHER = 'Will it rain in Lisbon tomorrow?';
const CODE = 'Write a TypeScript function that reverses a string.';
const PLAIN = 'Why do cats purr?';

function conversation(): Turn[][] {
  const first: Turn[] = [{ role: 'user', content: WEATHER }];
  const second: Turn[] = [
    ...first,
    { role: 'assistant', content: 'Light rain is likely in the afternoon.' },
    { role: 'user', content: CODE },
  ];
  const third: Turn[] = [
    ...second,
    { role: 'assistant', content: 'const reverse = (s: string) => [...s].reverse().join("");' },
    { role: 'user', content: PLAIN },
  ];
  return [first, second, third];
}

describe.each(FAMILIES)('$family: three turns of one chat with different wording', (entry) => {
  it('send the same tool list and the same cached system text on every turn', async () => {
    const turns = await Promise.all(
      conversation().map((messages, index) =>
        processTurn(`${entry.family}-turn-${index}`, entry.model.id, messages),
      ),
    );

    const heads = turns.map((turn) => cachedHead(entry.family, turn));
    expect(heads[1]).toBe(heads[0]);
    expect(heads[2]).toBe(heads[0]);
    expect((turns[0]!.llmRequest.tools ?? []).length).toBeGreaterThan(0);
  });

  it('repeat each turn up to its breakpoint at the start of the next one', async () => {
    const turns = await Promise.all(
      conversation().map((messages, index) =>
        processTurn(`${entry.family}-prefix-${index}`, entry.model.id, messages),
      ),
    );

    if (entry.family === 'GPT') {
      for (const [earlier, later] of [
        [turns[0]!, turns[1]!],
        [turns[1]!, turns[2]!],
      ] as const) {
        const written = openAIInputBeforeBreakpoint(earlier);
        const repeated = withoutMarkers(inputItems(later));
        expect(repeated.startsWith(written.slice(0, -1))).toBe(true);
      }
      return;
    }

    for (const [earlier, later] of [
      [turns[0]!, turns[1]!],
      [turns[1]!, turns[2]!],
    ] as const) {
      const written = anthropicPayload(earlier);
      const repeated = anthropicPayload(later);
      expect(withoutMarkers(repeated.system)).toBe(withoutMarkers(written.system));
      const breakpointAt = written.messages.findLastIndex((message) =>
        blocksOf(message.content).some((block) => block['cache_control'] !== undefined),
      );
      if (breakpointAt === -1) continue;
      const writtenBlocks = blocksOf(written.messages[breakpointAt]!.content);
      const markedBlock = writtenBlocks.findIndex((block) => block['cache_control'] !== undefined);
      expect(withoutMarkers(repeated.messages.slice(0, breakpointAt))).toBe(
        withoutMarkers(written.messages.slice(0, breakpointAt)),
      );
      expect(
        withoutMarkers(
          blocksOf(repeated.messages[breakpointAt]!.content).slice(0, markedBlock + 1),
        ),
      ).toBe(withoutMarkers(writtenBlocks.slice(0, markedBlock + 1)));
    }
  });

  it('switched off, the tool list follows the wording again', async () => {
    vi.stubEnv(STABLE_TURN_TOOLS_ENV, '0');
    const turns = await Promise.all(
      conversation().map((messages, index) =>
        processTurn(`${entry.family}-off-${index}`, entry.model.id, messages),
      ),
    );

    const lists = turns.map((turn) => JSON.stringify(turn.llmRequest.tools ?? []));
    expect(new Set(lists).size).toBeGreaterThan(1);
  });
});

describe('a per-turn memory hit', () => {
  const MEMORY = 'Remembered: the person keeps two cats and lives in Lisbon.';
  const history: Turn[] = [
    { role: 'user', content: 'What should I cook tonight?' },
    { role: 'assistant', content: 'A quick risotto would work.' },
    { role: 'user', content: PLAIN },
  ];

  it.each(FAMILIES)(
    '$family: leaves the tools and the cached system text alone',
    async ({ family, model }) => {
      const plain = await processTurn(`${family}-memory-miss`, model.id, history);
      mocks.memoryPrompt.value = MEMORY;
      const recalled = await processTurn(`${family}-memory-hit`, model.id, history);

      expect(JSON.stringify(recalled.llmRequest.messages)).toContain(MEMORY);
      expect(cachedHead(family, recalled)).toBe(cachedHead(family, plain));
      expect(cachedHead(family, recalled)).not.toContain(MEMORY);
    },
  );

  it('GPT: changes nothing before the history and carries the memory after it', async () => {
    const model = FAMILIES[1].model.id;
    const plain = await processTurn('gpt-history-miss', model, history);
    mocks.memoryPrompt.value = MEMORY;
    const recalled = await processTurn('gpt-history-hit', model, history);

    const before = openAIPayload(plain);
    const after = openAIPayload(recalled);
    const beforeItems = inputItems(plain);
    const afterItems = inputItems(recalled);
    const role = (item: unknown): string | undefined => (item as { role?: string }).role;
    const conversationOnly = (items: readonly unknown[]): string =>
      withoutMarkers(items.filter((item: unknown) => role(item) !== 'developer'));
    expect(after.instructions).toBe(before.instructions);
    expect(withoutMarkers(afterItems[0])).toBe(withoutMarkers(beforeItems[0]));
    expect(role(afterItems[0])).toBe('developer');
    expect(JSON.stringify(afterItems[0])).not.toContain(MEMORY);
    expect(afterItems.length).toBeGreaterThan(0);
    expect(conversationOnly(afterItems)).toBe(conversationOnly(beforeItems));

    const memoryAt = afterItems.findIndex(
      (item: unknown) => role(item) === 'developer' && JSON.stringify(item).includes(MEMORY),
    );
    const latestUserAt = afterItems.findLastIndex((item: unknown) => role(item) === 'user');
    expect(memoryAt).toBeGreaterThan(latestUserAt);
  });
});
