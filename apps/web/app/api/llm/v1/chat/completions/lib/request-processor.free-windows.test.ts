import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getDefaultModelFor, resolveMaxOutputTokens } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/server/rls-db');
type ScanModule1 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule2 = typeof import('./chat-attachment-hydration');
type ScanModule3 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule4 = typeof import('@/lib/server/user-identity');
type ScanModule5 = typeof import('@/app/api/chat/conversations/[id]/messages/lib/persist-message');
type ScanModule6 = typeof import('@/lib/services/free-trial-service');

const FREE_CHAT_MODEL = getDefaultModelFor('free', 'chat');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  persistMessage: vi.fn(),
  beginFree: vi.fn(),
  fitFree: vi.fn(),
  settleFree: vi.fn(),
  freeResetAt: vi.fn(),
}));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getUserScopedDb: vi.fn(async () => ({
    organizationId: null,
    db: { query: mocks.scopedQuery },
    userId: 'user-free',
  })),
}));

vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  enforceManagedContentSafetyPreference: mocks.enforceSafety,
}));

vi.mock('./chat-attachment-hydration', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  hydrateChatAttachments: mocks.hydrate,
}));

vi.mock('@/lib/services/managed-memory-context-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  loadManagedMemoryPolicy: mocks.loadPolicy,
}));

vi.mock('@/lib/server/user-identity', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  buildCustomInstructionsPreamble: mocks.customInstructions,
}));

vi.mock(
  '@/app/api/chat/conversations/[id]/messages/lib/persist-message',
  async (importOriginal) => ({
    ...(await importOriginal<ScanModule5>()),
    persistConversationMessage: mocks.persistMessage,
  }),
);

vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  beginFreeTrialRequest: mocks.beginFree,
  applyFreeTrialProviderBudget: mocks.fitFree,
  settleFreeTrialRequest: mocks.settleFree,
  freeTrialResetAt: mocks.freeResetAt,
}));

import { processRequest } from './request-processor';

const freeSubscription = {
  id: 'sub-free',
  user_id: 'user-free',
  plan_tier: 'free',
  status: 'active' as const,
  current_period_start: new Date('2026-07-01T00:00:00Z'),
  current_period_end: new Date('2026-08-01T00:00:00Z'),
  stripe_subscription_id: null,
  stripe_price_id: null,
};

const RESERVATION = {
  kind: 'free_trial' as const,
  userId: 'user-free',
  requestId: 'free-window-1',
  reservedMicrousd: 7_500,
};

function freeTurn(
  key: string,
  options: { model?: string; content?: string } = {},
): Promise<Awaited<ReturnType<typeof processRequest>>> {
  const request = new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model: options.model ?? FREE_CHAT_MODEL,
      messages: [{ role: 'user', content: options.content ?? 'Hello there' }],
      stream: false,
    }),
  });
  return processRequest(request, {
    ok: true,
    userId: 'user-free',
    token: 'session-token',
    subscription: freeSubscription,
  });
}

async function refusal(result: Awaited<ReturnType<typeof processRequest>>) {
  if (result.ok) throw new Error('expected the Free turn to be refused');
  const body = (await result.response.json()) as { error: Record<string, unknown> };
  return { response: result.response, error: body.error };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.persistMessage.mockResolvedValue({ id: '00000000-0000-4000-8000-000000000002' });
  mocks.beginFree.mockImplementation(async ({ requestId }: { requestId: string }) => ({
    ok: true,
    reservation: { ...RESERVATION, requestId },
  }));
  mocks.fitFree.mockReturnValue({ ok: true, maxOutputTokens: 1_024 });
  mocks.settleFree.mockResolvedValue(undefined);
  mocks.freeResetAt.mockResolvedValue(null);
});

describe('processRequest on the Free usage windows', () => {
  it('reserves a Free turn on the windows before the provider is called and fits its output to them', async () => {
    const result = await freeTurn('free-window-1');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(mocks.beginFree).toHaveBeenCalledTimes(1);
    expect(mocks.beginFree).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-free',
        eventPromoted: false,
        leaseSeconds: expect.any(Number),
        provider: result.provider,
        model: result.llmRequest.model,
      }),
    );
    const begun = mocks.beginFree.mock.calls[0]?.[0] as Record<string, unknown>;
    // Held at the turn's own bound, never the whole window (which starved the
    // turn's title and follow-up calls).
    expect(begun['estimatedMicrousd']).toEqual(expect.any(Number));
    expect(begun['minimumMicrousd']).toBeLessThanOrEqual(begun['estimatedMicrousd'] as number);
    expect(begun['feature']).toBe('chat');
    expect(result.freeTrial).toEqual(
      expect.objectContaining({ kind: 'free_trial', reservedMicrousd: 7_500 }),
    );
    expect(result.managedUsage).toBeUndefined();
    expect(mocks.fitFree).toHaveBeenCalledWith(
      expect.objectContaining({ reservation: result.freeTrial, provider: result.provider }),
    );
  });

  it.each(['auto', FREE_CHAT_MODEL])(
    'asks the Free windows for the whole output cap on a short build request (%s)',
    async (model) => {
      const result = await freeTurn('free-window-build-1', { model, content: 'make a calculator' });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const fitted = mocks.fitFree.mock.calls[0]?.[0] as { request: { max_tokens: number } };
      expect(fitted.request.max_tokens).toBe(resolveMaxOutputTokens(FREE_CHAT_MODEL));
    },
  );

  it('refuses a Free turn at the limit with 429, the reset time and Retry-After', async () => {
    const resetAt = new Date(Date.now() + 3_600_000).toISOString();
    mocks.beginFree.mockResolvedValue({ ok: false, code: 'budget_reached', resetAt });

    const { response, error } = await refusal(await freeTurn('free-window-2'));

    expect(response.status).toBe(429);
    expect(error['code']).toBe('free_trial_token_budget_reached');
    expect(error['type']).toBe('insufficient_quota');
    expect(error['resets_at']).toBe(resetAt);
    // The account's own windows refused, which a client words apart from a program stop.
    expect(error['reason']).toBe('account_cap');
    const retryAfter = Number(response.headers.get('Retry-After'));
    expect(retryAfter).toBeGreaterThan(3_590);
    expect(retryAfter).toBeLessThanOrEqual(3_600);
    expect(mocks.fitFree).not.toHaveBeenCalled();
  });

  it.each([
    ['is still being answered', 'in_progress', 'idempotency_in_progress'],
    ['was answered already', 'settled', 'idempotency_replay'],
  ])(
    'answers a message sent again that %s as a paid one, not with the limit',
    async (_when, repeated, code) => {
      mocks.beginFree.mockResolvedValue({
        ok: false,
        code: 'budget_reached',
        resetAt: null,
        repeated,
      });

      const { response, error } = await refusal(await freeTurn(`free-window-${repeated}`));

      expect(response.status).toBe(409);
      expect(error['code']).toBe(code);
      expect(error['message']).not.toContain('usage limit');
      expect(error).not.toHaveProperty('reason');
      expect(mocks.settleFree).not.toHaveBeenCalled();
    },
  );

  it('names the Free program reason beside the Free limit code when the program refuses', async () => {
    const resetAt = new Date(Date.now() + 3_600_000).toISOString();
    mocks.beginFree.mockResolvedValue({
      ok: false,
      code: 'program_refused',
      reason: 'public_budget_exhausted',
      resetAt,
      feature: 'chat',
    });

    const { response, error } = await refusal(await freeTurn('free-window-program'));

    expect(response.status).toBe(429);
    expect(error['code']).toBe('free_trial_token_budget_reached');
    expect(error['free_reason']).toBe('public_budget_exhausted');
    expect(error['resets_at']).toBe(resetAt);
  });

  it('sends no Free program reason when the account spent its own allowance', async () => {
    mocks.beginFree.mockResolvedValue({ ok: false, code: 'budget_reached', resetAt: null });

    const { error } = await refusal(await freeTurn('free-window-own'));

    expect(error).not.toHaveProperty('free_reason');
  });

  it('refuses without inventing a reset when the windows did not name one', async () => {
    mocks.beginFree.mockResolvedValue({ ok: false, code: 'budget_reached', resetAt: null });

    const { response, error } = await refusal(await freeTurn('free-window-3'));

    expect(response.status).toBe(429);
    expect(error['code']).toBe('free_trial_token_budget_reached');
    expect(error).not.toHaveProperty('resets_at');
    expect(response.headers.has('Retry-After')).toBe(false);
  });

  it('gives the reservation back and refuses when it cannot cover a single output token', async () => {
    const resetAt = new Date(Date.now() + 600_000).toISOString();
    mocks.fitFree.mockReturnValue({ ok: false, code: 'budget_reached' });
    mocks.freeResetAt.mockResolvedValue(resetAt);

    const { response, error } = await refusal(await freeTurn('free-window-4'));

    expect(mocks.settleFree).toHaveBeenCalledWith({
      reservation: expect.objectContaining({ kind: 'free_trial', reservedMicrousd: 7_500 }),
      outcome: 'failed',
      attempt: { outcome: 'failed', errorClass: 'free_trial_token_budget_reached' },
    });
    expect(mocks.freeResetAt).toHaveBeenCalledWith('user-free');
    expect(response.status).toBe(429);
    expect(error['resets_at']).toBe(resetAt);
    expect(error['reason']).toBe('account_cap');
  });

  it('tags a Free program stop with its own reason and sentence, not the account cap', async () => {
    const resetAt = new Date(Date.now() + 3_600_000).toISOString();
    mocks.beginFree.mockResolvedValue({
      ok: false,
      code: 'program_refused',
      reason: 'public_budget_exhausted',
      resetAt,
      feature: 'chat',
    });

    const { response, error } = await refusal(await freeTurn('free-window-6'));

    expect(response.status).toBe(429);
    expect(error['code']).toBe('free_trial_token_budget_reached');
    expect(error['reason']).toBe('public_budget_exhausted');
    expect(String(error['message'])).toMatch(/shared limit/);
    expect(error['resets_at']).toBe(resetAt);
  });

  it('names no reset when a hold cut to the per-hold cap cannot cover the first step', async () => {
    mocks.beginFree.mockImplementation(async ({ requestId }: { requestId: string }) => ({
      ok: true,
      reservation: { ...RESERVATION, requestId, heldAtCap: true },
    }));
    mocks.fitFree.mockReturnValue({ ok: false, code: 'budget_reached' });
    mocks.freeResetAt.mockResolvedValue(new Date(Date.now() + 600_000).toISOString());

    const { response, error } = await refusal(await freeTurn('free-window-5'));

    expect(mocks.settleFree).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'failed' }));
    expect(mocks.freeResetAt).not.toHaveBeenCalled();
    expect(response.status).toBe(429);
    expect(error['code']).toBe('free_trial_token_budget_reached');
    expect(error).not.toHaveProperty('resets_at');
    expect(response.headers.has('Retry-After')).toBe(false);
  });
});
