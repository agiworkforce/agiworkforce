import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { getDefaultModelFor } from '@agiworkforce/types';

type SafetyModule = typeof import('@/lib/services/managed-content-safety-service');
type HydrationModule = typeof import('./chat-attachment-hydration');
type MemoryModule = typeof import('@/lib/services/managed-memory-context-service');
type IdentityModule = typeof import('@/lib/server/user-identity');
type UsageModule = typeof import('@/lib/services/managed-usage-request-service');
type ProjectSpendModule = typeof import('@/lib/developer-api/project-spend');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type AttemptsModule = typeof import('@/lib/services/managed-usage-attempts');

const USER_ID = 'user-api';
const API_KEY_ID = '3f0f4f6e-8a43-4a43-9f0f-2f1f6c1f0a01';

const mocks = vi.hoisted(() => ({
  scopedQuery: vi.fn(),
  attempts: vi.fn(),
  reserve: vi.fn(),
  projectSpendRefusal: vi.fn(),
}));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    organizationId: null,
    db: { query: mocks.scopedQuery },
    userId: 'user-api',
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
  readManagedUsageAttempts: mocks.attempts,
}));
vi.mock('@/lib/developer-api/project-spend', async (importOriginal) => ({
  ...(await importOriginal<ProjectSpendModule>()),
  developerProjectSpendRefusal: mocks.projectSpendRefusal,
}));

import { CreditService } from '@/lib/services/credit-service';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import { processRequest } from './request-processor';

const DAY_MS = 24 * 60 * 60 * 1000;
const KEY = 'my-app:order-1042';

function chatRequest(): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': KEY },
    body: JSON.stringify({
      model: getDefaultModelFor('max', 'chat'),
      messages: [{ role: 'user', content: 'Say hi.' }],
    }),
  });
}

const auth = (apiKeyId?: string) => ({
  ok: true as const,
  userId: USER_ID,
  token: 'token',
  ...(apiKeyId ? { apiKeyId } : {}),
  subscription: {
    id: 'sub-api',
    user_id: USER_ID,
    plan_tier: 'max',
    status: 'active' as const,
    current_period_start: new Date(Date.now() - DAY_MS),
    current_period_end: new Date(Date.now() + 29 * DAY_MS),
    stripe_subscription_id: 'stripe-sub',
    stripe_price_id: 'stripe-price',
  },
});

const reserved = (): { idempotencyKey: string; requestHash: string } =>
  mocks.reserve.mock.calls.at(-1)![0];

function storedAttempt(status: string, requestHash: string): void {
  mocks.attempts.mockResolvedValue([{ idempotency_key: KEY, status, request_hash: requestHash }]);
}

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.scopedQuery.mockReset().mockResolvedValue([]);
  mocks.attempts.mockReset().mockResolvedValue([]);
  mocks.projectSpendRefusal.mockReset().mockResolvedValue(null);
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

describe('an API client that sends its Idempotency-Key again', () => {
  it('runs a new attempt when the first one failed', async () => {
    await processRequest(chatRequest(), auth(API_KEY_ID));
    const first = reserved();
    expect(first.idempotencyKey).toBe(KEY);

    storedAttempt('released', first.requestHash);
    const retried = await processRequest(chatRequest(), auth(API_KEY_ID));

    expect(retried.ok).toBe(true);
    expect(reserved().idempotencyKey).not.toBe(KEY);
    if (retried.ok) expect(retried.requestId).toBe(reserved().idempotencyKey);
  });

  it('keeps the key when the first one was charged, so the repeat is refused', async () => {
    await processRequest(chatRequest(), auth(API_KEY_ID));
    storedAttempt('completed', reserved().requestHash);
    await processRequest(chatRequest(), auth(API_KEY_ID));
    expect(reserved().idempotencyKey).toBe(KEY);
  });
});

describe('a key whose project reaches its limit as the request is admitted', () => {
  it('gets the refusal the limit check gives', async () => {
    mocks.reserve.mockRejectedValue(
      new ManagedUsageRequestError('limit', 429, 'project_spend_limit_held'),
    );
    const response = NextResponse.json({ error: { project_id: 'project-1' } }, { status: 429 });
    mocks.projectSpendRefusal.mockResolvedValue(response);

    const result = await processRequest(chatRequest(), auth(API_KEY_ID));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response).toBe(response);
    expect(mocks.projectSpendRefusal).toHaveBeenCalledWith({
      userId: USER_ID,
      apiKeyId: API_KEY_ID,
    });
  });
});
