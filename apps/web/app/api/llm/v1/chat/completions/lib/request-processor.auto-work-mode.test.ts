import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getAllowedModelsForTier, getModelMetadataById } from '@agiworkforce/types';

type FreeTrialModule = typeof import('@/lib/services/free-trial-service');
type ContentSafetyModule = typeof import('@/lib/services/managed-content-safety-service');

vi.mock('@/lib/services/free-trial-service', async (importOriginal) => {
  const actual = await importOriginal<FreeTrialModule>();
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

vi.mock('@/lib/services/managed-content-safety-service', async (importOriginal) => {
  const actual = await importOriginal<ContentSafetyModule>();
  return {
    ...actual,
    enforceManagedContentSafetyPreference: vi.fn(async () => ({ enabled: false, allowed: true })),
  };
});

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<LibServerRlsDbModule>()),
  getUserScopedDb: vi.fn(async (request: NextRequest) => {
    const { createDatabaseAdapterFake } = await import('@/test/database-adapter-fake');
    return {
      organizationId: null,
      db: createDatabaseAdapterFake(),
      userId: request.headers.get('idempotency-key')?.split(':')[0] ?? 'user-pro',
    };
  }),
}));

import { applyWorkMode, processRequest, type ChatCompletionRequest } from './request-processor';
type LibServerRlsDbModule = typeof import('@/lib/server/rls-db');

const TASK =
  'Research the five biggest CRM vendors, compare their pricing and features, then build a spreadsheet and write a one-page summary report.';

const FREE_CHAT_MODEL = (() => {
  const model = getAllowedModelsForTier('economy')
    .map((modelId) => getModelMetadataById(modelId))
    .find((candidate) => candidate?.tierPolicy?.minTier === 'free');
  if (!model) throw new Error('Canonical Free chat fixture is missing');
  return model.id;
})();

const DAY_MS = 86_400_000;

function subscription(userId: string, planTier: string) {
  const now = Date.now();
  return {
    id: `sub-${userId}`,
    user_id: userId,
    plan_tier: planTier,
    status: 'active' as const,
    current_period_start: new Date(now - 10 * DAY_MS),
    current_period_end: new Date(now + 20 * DAY_MS),
    stripe_subscription_id: `stripe-sub-${userId}`,
    stripe_price_id: `stripe-price-${userId}`,
  };
}

function turn(userId: string, body: Record<string, unknown>) {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': `${userId}:${crypto.randomUUID()}`,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify(body),
  });
}

async function errorCode(result: Awaited<ReturnType<typeof processRequest>>) {
  if (result.ok) return null;
  const body = (await result.response.json()) as { error?: { code?: string } };
  return body.error?.code ?? null;
}

describe('a turn that asks the server to decide', () => {
  it('passes the Work plan gate on Free, where an explicit Work turn is refused', async () => {
    const auth = {
      ok: true as const,
      userId: 'user-gated',
      token: 'session-token',
      subscription: subscription('user-gated', 'free'),
    };
    const ask = (workMode: string) =>
      processRequest(
        turn('user-gated', {
          model: FREE_CHAT_MODEL,
          messages: [{ role: 'user', content: TASK }],
          stream: true,
          work_mode: workMode,
        }),
        auth,
      );

    expect(await errorCode(await ask('agiwork'))).toBe('agi_work_plan_required');
    expect(await errorCode(await ask('auto'))).not.toBe('agi_work_plan_required');
  });

  it('answers a task in chat with the plan notice on Free, never a refusal', async () => {
    const result = await processRequest(
      turn('user-free', {
        model: FREE_CHAT_MODEL,
        messages: [{ role: 'user', content: TASK }],
        stream: true,
        work_mode: 'auto',
      }),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        subscription: subscription('user-free', 'free'),
      },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chatRequest.work_mode).toBe('chat');
    expect(result.chatRequest.agi_work_goal).toBeUndefined();
    expect(result.workModeResolution).toMatchObject({
      requested: 'auto',
      resolved: 'chat',
      withheld: 'plan_required',
    });
  });

  it('keeps an ordinary question in chat on Free without a notice', async () => {
    const result = await processRequest(
      turn('user-free', {
        model: FREE_CHAT_MODEL,
        messages: [{ role: 'user', content: 'What are autonomous agents?' }],
        stream: true,
        work_mode: 'auto',
      }),
      {
        ok: true,
        userId: 'user-free',
        token: 'session-token',
        subscription: subscription('user-free', 'free'),
      },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.chatRequest.work_mode).toBe('chat');
      expect(result.workModeResolution).toMatchObject({ resolved: 'chat', withheld: null });
    }
  });
});

describe('applyWorkMode for a promoted turn', () => {
  it('keeps the chat turn tools so no Work-only hold is taken', () => {
    const request: ChatCompletionRequest = {
      model: 'test-model',
      messages: [{ role: 'user', content: TASK }],
      stream: false,
      work_mode: 'agiwork',
      web_search: false,
    };

    applyWorkMode(request, { autoPromoted: true });

    expect(request.stream).toBe(true);
    expect(request.web_search).toBe(false);
    expect(request.web_fetch).toBeUndefined();
    expect(request.code_execution).toBeUndefined();
    expect(request.messages[0]).toMatchObject({ role: 'system' });
  });
});
