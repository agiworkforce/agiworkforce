import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDefaultModelFor } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule5 = typeof import('@/lib/services/free-trial-service');

const FREE_CHAT_MODEL = getDefaultModelFor('free', 'chat');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  persistMessage: vi.fn(),
  withdrawQuestion: vi.fn(async () => true),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async (request: NextRequest) => ({
    organizationId: null,
    db: { query: mocks.scopedQuery },
    userId: request.headers.get('x-test-user') ?? 'user-free',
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

vi.mock('@/app/api/chat/conversations/[id]/messages/lib/persist-message', () => ({
  persistConversationMessage: mocks.persistMessage,
  withdrawConversationQuestion: mocks.withdrawQuestion,
}));

vi.mock('@/lib/services/free-trial-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule5>();
  return {
    ...actual,
    beginFreeTrialRequest: vi.fn(async ({ userId, requestId }) => ({
      ok: true,
      reservation: { kind: 'free_trial', userId, requestId, reservedMicrousd: 25_000 },
    })),
    applyFreeTrialProviderBudget: vi.fn(() => ({ ok: true, maxOutputTokens: 1_024 })),
    settleFreeTrialRequest: vi.fn(async () => undefined),
  };
});

import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import { CreditService } from '@/lib/services/credit-service';
import { processRequest } from './request-processor';

const DISABLED_POLICY = {
  enabled: false,
  generateFromHistory: false,
  allowToolAssistedGeneration: false,
};

const freeSubscription = {
  id: 'sub-free',
  user_id: 'user-free',
  plan_tier: 'free',
  status: 'active' as const,
  current_period_start: new Date('2026-07-01T00:00:00Z'),
  current_period_end: new Date('2026-08-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-free',
  stripe_price_id: 'stripe-price-free',
};

const proSubscription = {
  ...freeSubscription,
  id: 'sub-pro',
  user_id: 'user-pro',
  plan_tier: 'premium',
  stripe_subscription_id: 'stripe-sub-pro',
  stripe_price_id: 'stripe-price-pro',
};

function chatRequest(key: string, body: Record<string, unknown>, testUser?: string): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
      ...(testUser ? { 'x-test-user': testUser } : {}),
    },
    body: JSON.stringify({
      model: FREE_CHAT_MODEL,
      messages: [{ role: 'user', content: 'Hello there' }],
      stream: false,
      ...body,
    }),
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const settleMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.enforceSafety.mockReset();
  mocks.hydrate.mockReset();
  mocks.loadPolicy.mockReset();
  mocks.customInstructions.mockReset();
  mocks.scopedQuery.mockReset();
  mocks.reserveManagedUsage.mockReset();
  mocks.persistMessage.mockReset();

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue(DISABLED_POLICY);
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.persistMessage.mockResolvedValue({ id: '00000000-0000-4000-8000-000000000002' });
});

describe('processRequest preflight concurrency', () => {
  it('reads the standing instructions while the safety preference is still in flight', async () => {
    const order: string[] = [];
    const safetyGate = deferred<void>();

    mocks.enforceSafety.mockImplementation(async () => {
      order.push('safety:start');
      await safetyGate.promise;
      order.push('safety:end');
      return { enabled: false, allowed: true };
    });
    mocks.customInstructions.mockImplementation(async () => {
      order.push('instructions:start');
      return null;
    });

    const pending = processRequest(chatRequest('perf-instructions-1', {}), {
      ok: true,
      userId: 'user-free',
      token: 'session-token',
      subscription: freeSubscription,
    });

    await settleMicrotasks();
    expect(order).toContain('instructions:start');
    expect(order).not.toContain('safety:end');

    safetyGate.resolve();
    await expect(pending).resolves.toMatchObject({ ok: true });
  });

  it('loads the memory policy while attachment hydration is still in flight', async () => {
    const order: string[] = [];
    const hydrationGate = deferred<void>();

    mocks.hydrate.mockImplementation(async () => {
      order.push('hydrate:start');
      await hydrationGate.promise;
      order.push('hydrate:end');
    });
    mocks.loadPolicy.mockImplementation(async () => {
      order.push('policy:start');
      return DISABLED_POLICY;
    });

    const pending = processRequest(chatRequest('perf-memory-1', {}), {
      ok: true,
      userId: 'user-free',
      token: 'session-token',
      subscription: freeSubscription,
    });

    await settleMicrotasks();
    expect(order).toContain('policy:start');
    expect(order).not.toContain('hydrate:end');

    hydrationGate.resolve();
    await expect(pending).resolves.toMatchObject({ ok: true });
  });

  it('checks the safety preference while the conversation ownership lookup is still in flight', async () => {
    const order: string[] = [];
    const ownershipGate = deferred<void>();
    const conversationId = '11111111-2222-4333-8444-555555555555';

    mocks.scopedQuery.mockImplementation(async () => {
      order.push('ownership:start');
      await ownershipGate.promise;
      order.push('ownership:end');
      return [{ id: conversationId, project_id: null, is_temporary: false }];
    });
    mocks.enforceSafety.mockImplementation(async () => {
      order.push('safety:start');
      return { enabled: false, allowed: true };
    });

    const pending = processRequest(
      chatRequest('perf-ownership-1', { conversation_id: conversationId }),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        subscription: freeSubscription,
      },
    );

    await settleMicrotasks();
    expect(order).toContain('safety:start');
    expect(order).not.toContain('ownership:end');

    ownershipGate.resolve();
    await expect(pending).resolves.toMatchObject({ ok: true });
  });

  it('reads the credit balance once for both the routing bias and the credit gate', async () => {
    const getBalance = vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
      account_id: 'acct-pro',
      credits_allocated_cents: 100_000,
      credits_remaining_cents: 90_000,
      credits_used_cents: 10_000,
    } as Awaited<ReturnType<typeof CreditService.getBalance>>);
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
    mocks.reserveManagedUsage.mockImplementation(
      async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
        db: {},
        userId: 'user-pro',
        idempotencyKey: 'perf-balance-1',
        requestHash: 'hash',
        leaseToken: 'lease',
        estimatedCostCents,
      }),
    );

    const result = await processRequest(chatRequest('perf-balance-1', {}, 'user-pro'), {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: proSubscription,
    });

    expect(result.ok).toBe(true);
    expect(getBalance).toHaveBeenCalledTimes(1);
  });

  it('re-reads the balance for the credit gate when the routing read failed', async () => {
    const getBalance = vi
      .spyOn(CreditService, 'getBalance')
      .mockRejectedValueOnce(new Error('balance read unavailable'))
      .mockResolvedValue({
        account_id: 'acct-pro',
        credits_allocated_cents: 100_000,
        credits_remaining_cents: 90_000,
        credits_used_cents: 10_000,
      } as Awaited<ReturnType<typeof CreditService.getBalance>>);
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
    vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
    mocks.reserveManagedUsage.mockImplementation(
      async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
        db: {},
        userId: 'user-pro',
        idempotencyKey: 'perf-balance-2',
        requestHash: 'hash',
        leaseToken: 'lease',
        estimatedCostCents,
      }),
    );

    const result = await processRequest(chatRequest('perf-balance-2', {}, 'user-pro'), {
      ok: true,
      userId: 'user-pro',
      token: 'session-token',
      subscription: proSubscription,
    });

    expect(result.ok).toBe(true);
    expect(getBalance).toHaveBeenCalledTimes(2);
  });
});

describe('durable user-turn admission', () => {
  const conversationId = '00000000-0000-4000-8000-000000000001';
  const userMessageId = '00000000-0000-4000-8000-000000000002';

  beforeEach(() => {
    mocks.scopedQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('from web_conversations')) {
        return [{ id: conversationId, project_id: null, is_temporary: false }];
      }
      return [];
    });
  });

  it('persists the exact client turn before returning a dispatchable request', async () => {
    const result = await processRequest(
      chatRequest('durable-admission-1', {
        conversation_id: conversationId,
        user_message: { id: userMessageId, metadata: {} },
      }),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        subscription: freeSubscription,
      },
    );

    expect(mocks.persistMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: expect.objectContaining({ conversationId, userId: 'user-free' }),
        message: expect.objectContaining({
          id: userMessageId,
          role: 'user',
          content: 'Hello there',
        }),
      }),
    );
    expect(result).toMatchObject({ ok: true, userMessageId });
  });

  it('fails closed before returning a provider request when persistence fails', async () => {
    mocks.persistMessage.mockRejectedValueOnce(new Error('database unavailable'));

    const result = await processRequest(
      chatRequest('durable-admission-2', {
        conversation_id: conversationId,
        user_message: { id: userMessageId, metadata: {} },
      }),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        subscription: freeSubscription,
      },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(503);
      await expect(result.response.json()).resolves.toMatchObject({
        error: {
          code: 'user_message_persistence_failed',
          message: expect.stringMatching(/No model request was sent/u),
        },
      });
    }
  });

  describe('while the chat is being answered', () => {
    const runId = '00000000-0000-4000-8000-0000000000b1';
    const now = '2026-12-26T10:00:00.000Z';
    const activeRun = {
      id: runId,
      user_id: 'user-free',
      request_id: 'agi.chat.web.send.other-tab',
      conversation_id: conversationId,
      origin_surface: 'web',
      work_mode: 'chat',
      state: 'running',
      provider: 'fixture',
      model: 'fixture-model',
      last_event_sequence: 0,
      cancellation_requested_at: null,
      completed_at: null,
      created_at: now,
      updated_at: now,
    };
    const asked = (key: string, stored: { answering_run_id: string | null } | null) => {
      mocks.scopedQuery.mockImplementation(async (sql: string) => {
        if (sql.includes('from public.cloud_agent_runs')) return [activeRun];
        if (sql.includes('as answering_run_id')) return stored ? [stored] : [];
        if (sql.includes('from web_conversations')) {
          return [{ id: conversationId, project_id: null, is_temporary: false }];
        }
        return [];
      });
      return processRequest(
        chatRequest(key, {
          conversation_id: conversationId,
          user_message: { id: userMessageId, metadata: {} },
        }),
        {
          ok: true,
          userId: 'user-free',
          token: 'session-token',
          subscription: freeSubscription,
        },
      );
    };

    it.each([
      ['a new question', 'new', null, false],
      ['a question the chat holds already', 'held', { answering_run_id: null }, false],
      ['the question that is being answered', 'own', { answering_run_id: runId }, true],
      ['a question an earlier run answered', 'old', { answering_run_id: userMessageId }, false],
    ])('refuses %s and saves nothing between the two', async (_name, key, stored, own) => {
      const result = await asked(`busy-${key}`, stored);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.response.status).toBe(409);
      expect(result.response.headers.get('X-AGI-Agent-Run-Id')).toBe(runId);
      await expect(result.response.json()).resolves.toMatchObject({
        error: {
          code: 'conversation_run_in_progress',
          run_id: runId,
          question_saved: stored !== null,
          question_being_answered: own,
        },
      });
      expect(mocks.persistMessage).not.toHaveBeenCalled();
      expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
    });
  });

  it('can take back only a question that this request added', async () => {
    const send = (key: string) =>
      processRequest(
        chatRequest(key, {
          conversation_id: conversationId,
          user_message: { id: userMessageId, metadata: {} },
        }),
        {
          ok: true,
          userId: 'user-free',
          token: 'session-token',
          subscription: freeSubscription,
        },
      );
    mocks.persistMessage.mockResolvedValueOnce({ id: userMessageId, inserted: true });
    const added = await send('question-added-1');
    if (!added.ok) throw new Error('the turn was refused');
    await expect(added.withdrawQuestion?.()).resolves.toBe(true);
    expect(mocks.withdrawQuestion).toHaveBeenCalledWith(
      expect.objectContaining({ messageId: userMessageId }),
    );

    mocks.persistMessage.mockResolvedValueOnce({ id: userMessageId, inserted: false });
    const held = await send('question-held-1');
    expect(held).toMatchObject({ ok: true });
    expect(held).not.toHaveProperty('withdrawQuestion');
  });

  describe('a turn that replaces an earlier one', () => {
    const replaced = [
      '00000000-0000-4000-8000-0000000000a1',
      '00000000-0000-4000-8000-0000000000a2',
    ];
    const replacing = (key: string) =>
      processRequest(
        chatRequest(
          key,
          {
            conversation_id: conversationId,
            user_message: { id: userMessageId, metadata: {}, replaces_message_ids: replaced },
          },
          'user-pro',
        ),
        { ok: true, userId: 'user-pro', token: 'session-token', subscription: proSubscription },
      );

    beforeEach(() => {
      vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
        account_id: 'acct-pro',
        credits_allocated_cents: 100_000,
        credits_remaining_cents: 90_000,
        credits_used_cents: 10_000,
      } as Awaited<ReturnType<typeof CreditService.getBalance>>);
      vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
      mocks.reserveManagedUsage.mockImplementation(
        async ({ estimatedCostCents }: { estimatedCostCents: number }) => ({
          db: {},
          userId: 'user-pro',
          idempotencyKey: 'replacing-turn',
          requestHash: 'hash',
          leaseToken: 'lease',
          estimatedCostCents,
        }),
      );
    });

    it('leaves the earlier turn alone when its usage is refused', async () => {
      mocks.reserveManagedUsage.mockRejectedValue(
        new ManagedUsageRequestError('The limit is reached.', 429, 'weekly_limit_reached'),
      );

      const result = await replacing('replace-refused-1');

      expect(result.ok).toBe(false);
      expect(mocks.persistMessage).not.toHaveBeenCalled();
    });

    it('replaces it only when the caller commits the admitted turn', async () => {
      const result = await replacing('replace-admitted-1');

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(mocks.persistMessage).not.toHaveBeenCalled();

      expect(await result.commitReplacedTurn?.()).toBeNull();
      expect(mocks.persistMessage).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          message: expect.objectContaining({ id: userMessageId, replacesMessageIds: replaced }),
        }),
      );
    });

    it('reports a question that cannot be saved', async () => {
      mocks.persistMessage.mockRejectedValue(new Error('database unavailable'));

      const result = await replacing('replace-unsaved-1');

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const refusal = await result.commitReplacedTurn?.();
      expect(refusal?.errorClass).toBe('user_message_persistence_failed');
      expect(refusal?.response.status).toBe(503);
    });
  });
});
