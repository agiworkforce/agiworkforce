import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryKeyValueStore } from '@agiworkforce/key-value';
import { SECOND_TRY_REQUEST_HEADER } from '@agiworkforce/cloud-contracts';
import { getDefaultModelFor } from '@agiworkforce/types';

type SafetyModule = typeof import('@/lib/services/managed-content-safety-service');
type HydrationModule = typeof import('./chat-attachment-hydration');
type MemoryModule = typeof import('@/lib/services/managed-memory-context-service');
type IdentityModule = typeof import('@/lib/server/user-identity');
type UsageModule = typeof import('@/lib/services/managed-usage-request-service');
type FreeModule = typeof import('@/lib/services/free-trial-service');
type KeyValueModule = typeof import('@/lib/server/key-value');
type AttemptsModule = typeof import('@/lib/services/managed-usage-attempts');
type RlsDbModule = typeof import('@/lib/server/rls-db');

const USER_ID = 'user-second-try';

const mocks = vi.hoisted(() => ({
  scopedQuery: vi.fn(),
  reserve: vi.fn(),
  beginFree: vi.fn(),
  store: null as unknown,
}));

vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => mocks.store,
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    organizationId: null,
    db: { query: mocks.scopedQuery },
    userId: 'user-second-try',
  })),
}));
vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => ({
  ...(await importOriginal<SafetyModule>()),
  enforceManagedContentSafetyPreference: async () => ({ enabled: false, allowed: true }),
}));
vi.mock('./chat-attachment-hydration', async (importOriginal) => ({
  ...(await importOriginal<HydrationModule>()),
  hydrateChatAttachments: async () => undefined,
}));
vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => ({
  ...(await importOriginal<MemoryModule>()),
  loadManagedMemoryPolicy: async () => ({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  }),
}));
vi.mock('@/lib/server/user-identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  buildCustomInstructionsPreamble: async () => null,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<UsageModule>()),
  reserveManagedUsageRequest: mocks.reserve,
}));
vi.mock('@/lib/services/managed-usage-attempts', async (importOriginal) => ({
  ...(await importOriginal<AttemptsModule>()),
  readManagedUsageAttempts: async () => [],
}));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeModule>()),
  beginFreeTrialRequest: mocks.beginFree,
}));

import { CreditService } from '@/lib/services/credit-service';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import { staysUncharged, unchargedDayMicrousd } from '@/lib/services/uncharged-day';
import { processRequest } from './request-processor';

const DAY_MS = 24 * 60 * 60 * 1000;

interface Sent {
  key?: string;
  marked?: boolean;
  plan?: 'max' | 'free';
  stream?: boolean;
  apiKeyId?: string;
}

function send({ key = 'agi.chat.web.turn-1-retry', marked = true, ...rest }: Sent = {}) {
  const plan = rest.plan ?? 'max';
  const request = new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
      ...(marked ? { [SECOND_TRY_REQUEST_HEADER]: '1' } : {}),
    },
    body: JSON.stringify({
      model: getDefaultModelFor(plan, 'chat'),
      messages: [{ role: 'user', content: 'Say hi.' }],
      stream: rest.stream ?? true,
    }),
  });
  return processRequest(request, {
    ok: true as const,
    userId: USER_ID,
    token: rest.apiKeyId ? `sk_test_${rest.apiKeyId}` : 'token',
    ...(rest.apiKeyId ? { apiKeyId: rest.apiKeyId } : {}),
    subscription: {
      id: 'sub-second-try',
      user_id: USER_ID,
      plan_tier: plan,
      status: 'active' as const,
      current_period_start: new Date(Date.now() - DAY_MS),
      current_period_end: new Date(Date.now() + 29 * DAY_MS),
      stripe_subscription_id: 'stripe-sub',
      stripe_price_id: 'stripe-price',
    },
  });
}

/** Uses up what the account may leave uncharged today. */
const spendDay = (plan: 'max' | 'free' = 'max') =>
  staysUncharged({
    userId: USER_ID,
    turnId: `spent-${plan}`,
    costMicrousd: unchargedDayMicrousd(plan),
    allowanceMicrousd: unchargedDayMicrousd(plan),
  });

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.store = createMemoryKeyValueStore();
  mocks.scopedQuery.mockReset().mockResolvedValue([]);
  mocks.beginFree.mockReset().mockResolvedValue({ ok: false, code: 'budget_reached' });
  mocks.reserve
    .mockReset()
    .mockImplementation(
      async (input: { estimatedCostMicrousd: number; idempotencyKey: string }) => ({
        ...input,
        leaseToken: 'lease',
        estimatedCostCents: Math.round(input.estimatedCostMicrousd / 10_000),
      }),
    );
  vi.spyOn(CreditService, 'getBalance').mockResolvedValue(null);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
});

describe('a second try an app makes by itself after an empty answer', () => {
  it.each(['max', 'free'] as const)(
    'holds nothing and ends as an empty turn once the day of a %s account is spent',
    async (plan) => {
      await spendDay(plan);
      const result = await send({ plan });

      expect(mocks.reserve).not.toHaveBeenCalled();
      expect(mocks.beginFree).not.toHaveBeenCalled();
      if (result.ok) throw new Error('the second try was made');
      expect(result.response.status).toBe(200);
      expect(result.response.headers.get('content-type')).toBe('text/event-stream');
      const events = (await result.response.text()).trim().split('\n\n');
      expect(events).toHaveLength(2);
      expect(JSON.parse(events[0]!.replace('data: ', ''))).toMatchObject({
        choices: [{ delta: { x_stream_error: { code: 'empty_response' } } }],
      });
      expect(events[1]).toBe('data: [DONE]');
    },
  );

  it('is made while the day has room, and its hold says that it stays free', async () => {
    const result = await send();
    expect(result.ok && result.managedUsage).toMatchObject({ secondTry: true });
    expect(mocks.reserve).toHaveBeenCalledTimes(1);
  });

  it('is made one at a time', async () => {
    expect((await send()).ok).toBe(true);
    expect((await send({ key: 'agi.chat.web.turn-2-retry' })).ok).toBe(false);
    expect(mocks.reserve).toHaveBeenCalledTimes(1);
  });

  it('gives its place back when the turn is refused before it starts', async () => {
    mocks.reserve.mockRejectedValueOnce(
      new ManagedUsageRequestError('limit', 429, 'managed_usage_weekly_limit_reached'),
    );
    const refused = await send();
    expect(!refused.ok && refused.response.status).toBe(429);
    expect((await send({ key: 'agi.chat.web.turn-2-retry' })).ok).toBe(true);
  });

  it('is not made when the store cannot answer', async () => {
    mocks.store = null;
    expect((await send()).ok).toBe(false);
    expect(mocks.reserve).not.toHaveBeenCalled();
  });

  it.each([
    ['the person pressed Retry themselves', { marked: false }],
    ['an API key sent it', { apiKeyId: '3f0f4f6e-8a43-4a43-9f0f-2f1f6c1f0a01' }],
    ['it is not streamed', { stream: false }],
  ])('is a turn like any other when %s', async (_name, sent) => {
    await spendDay();
    const result = await send(sent);
    expect(result.ok).toBe(true);
    expect(result.ok && result.managedUsage).not.toHaveProperty('secondTry');
  });
});
