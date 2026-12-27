import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getProviderConfig, listCanonicalModels, type ModelMetadata } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/managed-content-safety-service');
type ScanModule1 = typeof import('./chat-attachment-hydration');
type ScanModule2 = typeof import('@/lib/services/managed-memory-context-service');
type ScanModule3 = typeof import('@/lib/server/user-identity');
type ScanModule4 = typeof import('@/lib/services/managed-usage-request-service');

const mocks = vi.hoisted(() => ({
  enforceSafety: vi.fn(),
  hydrate: vi.fn(),
  loadPolicy: vi.fn(),
  customInstructions: vi.fn(),
  scopedQuery: vi.fn(),
  reserveManagedUsage: vi.fn(),
  admitRun: vi.fn(),
  admitContinuation: vi.fn(),
}));

// The count and the run record live in the key-value store and are tested on
// their own; these tests pin which admission a research request goes through.
vi.mock('@/lib/server/deep-research-count', async (importOriginal) => ({
  ...(await importOriginal<DeepResearchCountModule>()),
  admitDeepResearchRun: mocks.admitRun,
  admitDeepResearchContinuation: mocks.admitContinuation,
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<LibServerRlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.scopedQuery },
    userId: 'user-max',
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
import { processRequest } from './request-processor';
import type { AuthGateSuccess } from './auth-gate';
type DeepResearchCountModule = typeof import('@/lib/server/deep-research-count');
type LibServerRlsDbModule = typeof import('@/lib/server/rls-db');

const alwaysReasoningModel: ModelMetadata = (() => {
  const model = listCanonicalModels().find(
    (candidate) =>
      getProviderConfig(candidate.provider)?.outputLimitIncludesReasoning === true &&
      candidate.provider === 'openai' &&
      candidate.reasoning?.canDisableThinking === false &&
      (candidate.reasoning.supportedEfforts ?? []).includes('xhigh') &&
      candidate.maxOutputTokens === 128_000 &&
      candidate.tierPolicy?.minTier !== 'max',
  );
  if (!model) throw new Error('the catalogue carries no OpenAI model that always reasons');
  return model;
})();

const maxSubscription = {
  id: 'sub-max',
  user_id: 'user-max',
  plan_tier: 'max',
  status: 'active' as const,
  current_period_start: new Date('2026-11-01T00:00:00Z'),
  current_period_end: new Date('2026-12-01T00:00:00Z'),
  stripe_subscription_id: 'stripe-sub-max',
  stripe_price_id: 'stripe-price-max',
};

function chatRequest(key: string, extra: Record<string, unknown>): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': key,
      'x-agi-surface': 'web',
    },
    body: JSON.stringify({
      model: alwaysReasoningModel.id,
      messages: [{ role: 'user', content: 'Compare three vector databases.' }],
      stream: true,
      research: true,
      ...extra,
    }),
  });
}

function auth(): AuthGateSuccess {
  return {
    ok: true,
    userId: 'user-max',
    token: 'session-token',
    subscription: maxSubscription,
    boundSurface: 'web',
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();

  mocks.enforceSafety.mockResolvedValue({ enabled: false, allowed: true });
  mocks.hydrate.mockResolvedValue(undefined);
  mocks.loadPolicy.mockResolvedValue({
    enabled: false,
    generateFromHistory: false,
    allowToolAssistedGeneration: false,
  });
  mocks.customInstructions.mockResolvedValue(null);
  mocks.scopedQuery.mockResolvedValue([]);
  mocks.reserveManagedUsage.mockImplementation(
    async ({ estimatedCostMicrousd }: { estimatedCostMicrousd: number }) => ({
      db: {},
      userId: 'user-max',
      idempotencyKey: 'reasoning-budget',
      requestHash: 'hash',
      leaseToken: 'lease',
      estimatedCostMicrousd,
    }),
  );
  vi.spyOn(CreditService, 'getBalance').mockResolvedValue({
    account_id: 'acct-max',
    credits_allocated_cents: 100_000,
    credits_remaining_cents: 90_000,
    credits_used_cents: 10_000,
  } as Awaited<ReturnType<typeof CreditService.getBalance>>);
  vi.spyOn(CreditService, 'checkAvailableMicrousd').mockResolvedValue(true);
  mocks.admitRun.mockResolvedValue({ runId: 'run-counted', release: async () => undefined });
  mocks.admitContinuation.mockResolvedValue({
    runId: 'run-continued',
    release: async () => undefined,
  });
});

const APPROVED_STEP = {
  id: 'plan-1',
  type: 'search',
  description: 'Compare vector database benchmarks',
  status: 'pending',
};

describe('which Deep Research admission a request takes', () => {
  it('counts a research request that is not a continuation', async () => {
    const result = await processRequest(chatRequest('research-new', {}), auth());

    expect(result.ok).toBe(true);
    expect(mocks.admitRun).toHaveBeenCalledWith({
      userId: 'user-max',
      plan: 'max',
      question: 'Compare three vector databases.',
    });
    expect(mocks.admitContinuation).not.toHaveBeenCalled();
    expect(result.ok && result.researchRunId).toBe('run-counted');
  });

  it('sends a resume with no run id through the continuation admission, which counts it', async () => {
    const result = await processRequest(
      chatRequest('research-resume-no-id', {
        research_resume: { sources: [], steps: [], approved_steps: [APPROVED_STEP] },
      }),
      auth(),
    );

    expect(result.ok).toBe(true);
    expect(mocks.admitContinuation).toHaveBeenCalledWith({
      userId: 'user-max',
      plan: 'max',
      runId: undefined,
      approvedSteps: [expect.objectContaining({ description: APPROVED_STEP.description })],
      priorSteps: [],
      question: 'Compare three vector databases.',
    });
    expect(result.ok && result.researchRunId).toBe('run-continued');
  });

  it('passes the run id the client carried to the continuation admission', async () => {
    const runId = '11111111-1111-4111-8111-111111111111';
    await processRequest(
      chatRequest('research-resume-id', {
        research_resume: { sources: [], steps: [], approved_steps: [APPROVED_STEP], run_id: runId },
      }),
      auth(),
    );

    expect(mocks.admitContinuation).toHaveBeenCalledWith(expect.objectContaining({ runId }));
    expect(mocks.admitRun).not.toHaveBeenCalled();
  });

  it('hands the continuation admission the steps it would run, so they are checked against the run (S-F77)', async () => {
    const runId = '11111111-1111-4111-8111-111111111111';
    const step = { ...APPROVED_STEP, query: 'vector database benchmarks 2026' };
    await processRequest(
      chatRequest('research-resume-steps', {
        research_resume: { sources: [], steps: [], approved_steps: [step], run_id: runId },
      }),
      auth(),
    );

    expect(mocks.admitContinuation).toHaveBeenCalledWith(
      expect.objectContaining({
        runId,
        approvedSteps: [
          expect.objectContaining({ description: step.description, query: step.query }),
        ],
      }),
    );
  });

  it('keeps what a finished step searched for, so resuming the run is not counted again', async () => {
    const runId = '11111111-1111-4111-8111-111111111111';
    const finished = {
      ...APPROVED_STEP,
      status: 'completed',
      query: 'vector database benchmarks 2026',
    };
    const result = await processRequest(
      chatRequest('research-resume-finished-step', {
        research_resume: { sources: [], steps: [finished], run_id: runId },
      }),
      auth(),
    );

    expect(mocks.admitContinuation).toHaveBeenCalledWith(
      expect.objectContaining({
        priorSteps: [
          expect.objectContaining({ description: finished.description, query: finished.query }),
        ],
      }),
    );
    expect(result.ok && result.researchResume?.steps[0]?.query).toBe(finished.query);
  });
});

describe('a plan that was cancelled or started elsewhere', () => {
  const CONVERSATION = '11111111-1111-4111-8111-111111111112';
  const PLAN = '11111111-1111-4111-8111-111111111113';
  const PLAN_ROW = { named: true, acted_on: true, started: false, finished: false };
  const start = (key: string, standing: Record<string, unknown>[], resume = {}) => {
    mocks.scopedQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('as started')) return standing;
      return sql.includes('web_conversations') ? [{ id: CONVERSATION, is_temporary: false }] : [];
    });
    return processRequest(
      chatRequest(key, {
        conversation_id: CONVERSATION,
        research_resume: {
          approved_steps: [APPROVED_STEP],
          plan_message_id: PLAN,
          ...resume,
        },
      }),
      auth(),
    );
  };

  it.each([
    ['cancelled', [{ ...PLAN_ROW, cancelled: true }], 'research_plan_cancelled'],
    ['replaced', [], 'research_plan_replaced'],
    ['started', [{ ...PLAN_ROW, waiting: true, started: true }], 'research_plan_replaced'],
  ])('is not started when it was %s, and nothing is counted', async (name, standing, code) => {
    const result = await start(`research-plan-${name}`, standing);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(409);
    expect(await result.response.json()).toMatchObject({ error: { code } });
    expect(mocks.admitContinuation).not.toHaveBeenCalled();
    expect(mocks.reserveManagedUsage).not.toHaveBeenCalled();
  });

  it('is started when the person starts the cancelled plan again', async () => {
    const again = { retries_run: true };
    const result = await start('research-plan-again', [{ ...PLAN_ROW, cancelled: true }], again);
    expect(result.ok).toBe(true);
  });
});

describe('whether an answer offers Deep Research', () => {
  const QUESTION = 'Research and compare the market for vector databases, citing sources.';
  const offered = async (key: string, over: Partial<AuthGateSuccess['subscription']> = {}) => {
    const ask = { messages: [{ role: 'user', content: QUESTION }], research: false };
    const gate = auth();
    const result = await processRequest(chatRequest(key, ask), {
      ...gate,
      subscription: { ...gate.subscription, ...over },
    } as AuthGateSuccess);
    expect(result.ok && result.resolvedTaskType).toBe('research');
    return result.ok ? result.researchOffer : undefined;
  };

  it('offers it to an account that can run it', async () => {
    expect(await offered('offer-max')).toBe(true);
  });

  it('offers it under the question that asks for research, not under the ones after it', async () => {
    const follow = async (key: string, text: string) => {
      const result = await processRequest(
        chatRequest(key, {
          messages: [
            { role: 'user', content: QUESTION },
            { role: 'assistant', content: 'Three of them lead the market.' },
            { role: 'user', content: text },
          ],
          research: false,
        }),
        auth(),
      );
      expect(result.ok && result.resolvedTaskType).toBe('research');
      return result.ok ? result.researchOffer : undefined;
    };

    expect(await follow('offer-after-thanks', 'thanks')).toBeUndefined();
    expect(await follow('offer-asked-again', QUESTION)).toBe(true);
  });

  it('does not offer it in Lockdown mode, which would refuse the run', async () => {
    mocks.scopedQuery.mockImplementation(async (sql: string) =>
      sql.includes('user_settings') ? [{ settings: { lockdown: { enabled: true } } }] : [],
    );
    expect(await offered('offer-lockdown')).toBeUndefined();
  });
});
