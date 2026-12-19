import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  getDefaultAutoRoutingProfile,
  getDefaultModelFor,
  resolveMaxOutputTokens,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');

const PREMIUM_CHAT_MODEL = getDefaultModelFor('premium', 'chat');
const AUTO_MODEL = getDefaultAutoRoutingProfile().id;

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
}));

// The member layers of the route policy are read on the service connection
// (readRouteAccessPolicy); this workspace sets none of them.
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: async () => [], execute: async () => 0 }),
}));

vi.mock('@/lib/server/rls-db', () => ({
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

import { CreditService } from '@/lib/services/credit-service';
import { MAP_SEARCH_TOOL_NAME } from '@/lib/services/map-search-tool-service';
import { TIME_TOOL_NAME } from '@/lib/services/time-tool-service';
import { CURRENCY_TOOL_NAME } from '@/lib/services/currency-tool-service';
import { WEATHER_TOOL_NAME } from '@/lib/services/weather-tool-service';
import { processRequest } from './request-processor';
import type { AuthGateSuccess } from './auth-gate';
import { getUserScopedDb, type UserScopedDb } from '@/lib/server/rls-db';

const DISABLED_POLICY = {
  enabled: false,
  generateFromHistory: false,
  allowToolAssistedGeneration: false,
};

const proSubscription = {
  id: 'sub-pro',
  user_id: 'user-pro',
  plan_tier: 'premium',
  status: 'active' as const,
  current_period_start: new Date('2026-07-01T00:00:00Z'),
  current_period_end: new Date('2026-08-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-pro',
  stripe_price_id: 'stripe-price-pro',
};

function chatRequest(
  key: string,
  message = 'Show coffee shops near me on a map.',
  options: { maxTokens?: number; model?: string } = {},
): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model: options.model ?? PREMIUM_CHAT_MODEL,
      messages: [{ role: 'user', content: message }],
      stream: true,
      ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
      x_interactive_cards: { supported: ['map-search.v1'], canRespond: false },
    }),
  });
}

function auth(overrides: Partial<AuthGateSuccess> = {}): AuthGateSuccess {
  return {
    ok: true,
    userId: 'user-pro',
    token: 'session-token',
    subscription: proSubscription,
    boundSurface: 'web',
    ...overrides,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue(DISABLED_POLICY);
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
      db: {},
      userId: 'user-pro',
      idempotencyKey: 'surface-binding',
      requestHash: 'hash',
      leaseToken: 'lease',
      estimatedCostCents,
    }),
  );

  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct-pro',
    credits_allocated_cents: 100_000,
    credits_remaining_cents: 90_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

describe('processRequest surface binding', () => {
  it.each([null, '33333333-3333-4333-8333-333333333333'])(
    'binds the browser surface and forwards admitted workspace %s to attachment hydration',
    async (organizationId) => {
      vi.mocked(getUserScopedDb).mockResolvedValueOnce({
        db: { query: mocks.scopedQuery } as unknown as UserScopedDb['db'],
        userId: 'user-pro',
        organizationId,
      });
      const result = await processRequest(chatRequest('surface-web-1'), auth());

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.chatSurface).toBe('web');
      expect(mocks.hydrate.mock.calls[0]?.[4]).toBe(organizationId);
      expect(result.chatRequest.tools?.map((tool) => tool.function.name)).toContain(
        MAP_SEARCH_TOOL_NAME,
      );
    },
  );

  it('pins a trusted developer credential to a developer surface despite a spoofed header', async () => {
    const result = await processRequest(
      chatRequest('surface-dev-1'),
      auth({ surfaceClass: 'developer' }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatSurface).toBe('cli');
    // Since 7219ff9e33 the cli gets the live-data lookups, answered as text, and nothing else.
    expect((result.chatRequest.tools ?? []).map((tool) => tool.function.name).sort()).toEqual(
      [TIME_TOOL_NAME, CURRENCY_TOOL_NAME, WEATHER_TOOL_NAME].sort(),
    );
  });

  it('pins an API key to the api surface despite a spoofed header', async () => {
    const result = await processRequest(
      chatRequest('surface-key-1'),
      auth({ token: 'sk_live_abc123' }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatSurface).toBe('api');
    expect(result.chatRequest.tools ?? []).toEqual([]);
    expect(mocks.customInstructions).not.toHaveBeenCalled();
  });

  it('enforces the visible response budget on web chat independently of routing work', async () => {
    const result = await processRequest(
      chatRequest('surface-budget-1', 'Did the deployment succeed? Answer in one sentence.', {
        model: AUTO_MODEL,
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.responseBudget).toMatchObject({
      depth: 'one_sentence',
      format: 'sentence',
      outputTokenBudget: 128,
      source: 'explicit',
    });
    expect(result.maxTokens).toBe(128);
    expect(result.llmRequest.messages.map((message) => message.content).join('\n')).toContain(
      'Use one concise sentence.',
    );
  });

  it("gives a short build request on Auto the routed model's whole output cap", async () => {
    const result = await processRequest(
      chatRequest('surface-budget-build-1', 'make a calculator', { model: AUTO_MODEL }),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.responseBudget).toMatchObject({ depth: 'normal', source: 'default' });
    expect(result.maxTokens).toBe(resolveMaxOutputTokens(result.chatRequest.model));
    expect(result.llmRequest.max_tokens).toBe(resolveMaxOutputTokens(result.chatRequest.model));
  });

  it('leaves an explicitly selected model outside the adaptive Auto budget', async () => {
    const result = await processRequest(
      chatRequest('surface-budget-manual-1', 'Did the deployment succeed? Answer in one sentence.'),
      auth(),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.responseBudget).toBeUndefined();
    expect(result.maxTokens).toBeGreaterThan(128);
    expect(result.llmRequest.messages.map((message) => message.content).join('\n')).not.toContain(
      'Use one concise sentence.',
    );
  });

  it('preserves API caller output control', async () => {
    const result = await processRequest(
      chatRequest('surface-budget-api-1', 'Did the deployment succeed?', { maxTokens: 777 }),
      auth({ token: 'sk_live_abc123' }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.responseBudget).toBeUndefined();
    expect(result.maxTokens).toBe(777);
  });
});
