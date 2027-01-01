import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/routing');
type ScanModule1 = typeof import('@agiworkforce/types');
type ScanModule2 = typeof import('@/lib/services/llm-cost-calculator');
type ScanModule3 = typeof import('@agiworkforce/provider-protocol');
type ScanModule4 = typeof import('@/app/api/llm/v1/chat/completions/lib/capability-preamble');
type ScanModule5 = typeof import('@/lib/services/organization-policy-gate');
type OriginalModule1 = typeof import('@/lib/services/spend-limit-service');

vi.mock('server-only', () => ({}));
vi.mock('@agiworkforce/routing', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    classifyTaskLocally: vi.fn(() => ({ type: 'general', confidence: 0.8 })),
    resolveAutoRoute: vi.fn(),
  };
});
vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return {
    ...actual,
    getSlotForModel: vi.fn(() => 'general_balanced_pro'),
    isFlagshipModel: vi.fn(() => false),
  };
});
// 6048b47b6d made the pre-turn spend gate refuse a turn whose organization
// spend state cannot be read. The executor reads it through the privileged
// adapter, which a unit test must never reach, so each test states the answer.
const spendLimit = vi.hoisted(() => ({ evaluateSpendLimit: vi.fn() }));
vi.mock('@/lib/services/spend-limit-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  evaluateSpendLimit: spendLimit.evaluateSpendLimit,
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: vi.fn() },
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  estimateMicrousdOf: (source: { estimatedCostMicrousd?: number; estimatedCostCents: number }) =>
    source.estimatedCostMicrousd ?? Math.round(source.estimatedCostCents) * 10_000,

  UPGRADE_HREF: '/pricing',
  fingerprintManagedUsageRequest: vi.fn(() => 'request-hash'),
  reserveManagedUsageRequest: vi.fn(),
  markManagedUsageProviderStarted: vi.fn(),
  finalizeManagedUsageRequest: vi.fn(),
  MANAGED_CHAT_CONTRACT_VERSION: '2026-07-15',
  ManagedUsageRequestError: class ManagedUsageRequestError extends Error {},
  createManagedUsageErrorBody: vi.fn(),
  markManagedUsageClientDelivered: vi.fn(),
  parseManagedUsageIdempotencyKey: vi.fn(),
  coverManagedUsageStep: vi.fn(async () => ({
    operationResult: 'covered',
    estimatedCostCents: 2,
  })),
  resolveManagedQuotaRecovery: vi.fn(),
}));
vi.mock('@/lib/services/llm-cost-calculator', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  LLMCostCalculator: {
    calculateListCost: vi.fn(() => null),
    calculateListCostMicrousd: vi.fn(() => null),
    estimateListCost: vi.fn(() => null),
    estimateListCostMicrousd: vi.fn(() => null),
    estimateCost: vi.fn(() => 2),
    estimateCostMicrousd: vi.fn(() => 20_000),
    calculateCost: vi.fn(() => 3),
    calculateCostMicrousd: vi.fn(() => 30_000),
  },
}));
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  buildServerProviderAdapter: vi.fn(),
  toGenericUpstreamError: vi.fn(),
  buildProtocolRouteAdapter: vi.fn(),
  listAvailableManagedProviderIds: vi.fn(() => new Set()),
  resolveProviderFromModel: vi.fn(() => 'anthropic'),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/adapter-response', () => ({
  drainToLlmResponse: vi.fn(),
  partialCallOf: vi.fn(() => undefined),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/capability-preamble', async (importOriginal) => {
  const actual = await importOriginal<ScanModule4>();
  return { ...actual, buildCapabilityPreamble: vi.fn(actual.buildCapabilityPreamble) };
});
type ManagedComputeAccessOriginalModule = typeof import('@/lib/services/managed-compute-access');
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => {
  const actual = await importOriginal<ManagedComputeAccessOriginalModule>();
  return {
    ...actual,
    evaluateManagedComputeAccess: vi.fn(actual.evaluateManagedComputeAccess),
  };
});
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  resolveSecretHandlingPolicy: vi.fn(),
}));
vi.mock('@agiworkforce/provider-protocol', async (importOriginal) => {
  const actual = await importOriginal<ScanModule3>();
  return {
    ...actual,
    openAIWireRequestToChatRequest: vi.fn((value) => value),
  };
});

import { resolveAutoRoute } from '@agiworkforce/routing';
import {
  getDefaultModelFor,
  getPlanMaxScheduledTasks,
  getSlotForModel,
  isFlagshipModel,
} from '@agiworkforce/types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  buildCapabilityPreamble,
  servingModelFor,
} from '@/app/api/llm/v1/chat/completions/lib/capability-preamble';
import { SubscriptionService } from '@/lib/services/subscription-service';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import {
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest,
  markManagedUsageProviderStarted,
  reserveManagedUsageRequest,
} from '@/lib/services/managed-usage-request-service';
import {
  buildServerProviderAdapter,
  listAvailableManagedProviderIds,
} from '@/lib/services/provider-adapter-service';
import { providerKeepsInputsOutOfTraining } from '@agiworkforce/model-registry';
import { openAIWireRequestToChatRequest } from '@agiworkforce/provider-protocol';
import { resolveSecretHandlingPolicy } from '@/lib/services/organization-policy-gate';
import { drainToLlmResponse } from '@/app/api/llm/v1/chat/completions/lib/adapter-response';
import { evaluateManagedComputeAccess } from '@/lib/services/managed-compute-access';
import { executeScheduledAgent, scheduledAgentExecutor } from './scheduled-agent-executor';
import type { ScheduleTask } from './schedule-service';
import { createWorkspaceMemberDatabaseFake } from '@/test/database-adapter-fake';

const task: ScheduleTask = {
  id: 'task-1',
  userId: 'user-1',
  name: 'Briefing',
  description: null,
  scheduleType: 'cron',
  cronExpression: '0 9 * * *',
  executeAt: null,
  intervalMs: null,
  timezone: 'UTC',
  isEnabled: true,
  expiresAt: null,
  maxExecutions: null,
  executionCount: 1,
  actionType: 'agent',
  actionConfig: null,
  prompt: 'Write my briefing',
  model: 'auto-balanced',
  status: 'active',
  lastExecutedAt: null,
  nextExecutionAt: null,
  lastError: null,
  metadata: null,
  createdAt: '2026-07-01T00:00:00.000Z',
  updatedAt: '2026-07-01T00:00:00.000Z',
};

const STRIPE_KEY = `sk_live_${'a'.repeat(30)}`;
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const scopedDb = createWorkspaceMemberDatabaseFake(ORGANIZATION_ID);
const executionScope = {
  db: scopedDb,
  userId: 'user-1',
  organizationId: ORGANIZATION_ID,
};

describe('scheduled managed agent executor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    spendLimit.evaluateSpendLimit.mockResolvedValue({
      allowed: true,
      code: 'allowed',
      reason: 'Within the workspace spend limit.',
      state: null,
    });
    vi.mocked(SubscriptionService.getSubscription).mockResolvedValue({
      plan_tier: 'premium',
      status: 'active',
    } as never);
    vi.mocked(getSlotForModel).mockReturnValue('general_balanced_pro');
    vi.mocked(isFlagshipModel).mockReturnValue(false);
    vi.mocked(resolveSecretHandlingPolicy).mockResolvedValue({
      mode: 'warn',
      organizationId: null,
    });
    vi.mocked(resolveAutoRoute).mockReturnValue({
      status: 'selected',
      requestedSelection: 'auto-balanced',
      requestedProfile: 'balanced',
      effectiveProfile: 'balanced',
      taskType: 'general',
      modelKey: 'model-key',
      provider: 'openai',
      providerModelId: 'provider-model-id',
      routeId: 'route-1',
      harnessId: 'managed/chat',
      fallbacks: [],
      reason: 'preferred_slot',
    });
    vi.mocked(reserveManagedUsageRequest).mockResolvedValue({
      db: { query: vi.fn() },
      userId: 'user-1',
      idempotencyKey: 'schedule-run:run-1',
      requestHash: 'request-hash',
      leaseToken: 'lease-1',
      estimatedCostMicrousd: 20_000,
    } as never);
    vi.mocked(markManagedUsageProviderStarted).mockResolvedValue();
    vi.mocked(finalizeManagedUsageRequest).mockResolvedValue({
      requestStatus: 'completed',
      operationResult: 'finalized',
      settlementStatus: 'succeeded',
      actualCostCents: 3,
      actualCostMicrousd: 30_000,
    });
    vi.mocked(buildServerProviderAdapter).mockReturnValue({
      stream: vi.fn(() => ({}) as never),
    } as never);
    vi.mocked(drainToLlmResponse).mockResolvedValue({
      providerElapsedMs: 0,
      model: 'model-key',
      content: 'Completed result',
      promptTokens: 100,
      completionTokens: 20,
      totalTokens: 120,
    });
  });

  it('rejects unsupported action types instead of pretending they ran', async () => {
    await expect(
      executeScheduledAgent(
        { ...task, actionType: 'workflow' },
        new AbortController().signal,
        'run-1',
        executionScope,
      ),
    ).rejects.toThrow(/unsupported scheduled action/i);
    expect(buildServerProviderAdapter).not.toHaveBeenCalled();
  });

  it('rejects a claimed scope whose owner does not match the task', async () => {
    await expect(
      executeScheduledAgent(task, new AbortController().signal, 'run-1', {
        ...executionScope,
        userId: 'other-user',
      }),
    ).rejects.toThrow(/scope does not match/i);
    expect(SubscriptionService.getSubscription).not.toHaveBeenCalled();
  });

  it('fails closed when the requested model route is unavailable', async () => {
    vi.mocked(resolveAutoRoute).mockReturnValueOnce({
      status: 'unavailable',
      code: 'no_eligible_route',
      requestedSelection: 'auto-balanced',
      requestedProfile: 'balanced',
      effectiveProfile: 'balanced',
      taskType: 'general',
      reasons: ['no eligible route'],
    });

    await expect(
      executeScheduledAgent(task, new AbortController().signal, 'run-1', executionScope),
    ).rejects.toThrow(/not available/i);
  });

  it('blocks the provider call when the account has no available usage budget', async () => {
    vi.mocked(reserveManagedUsageRequest).mockRejectedValueOnce(
      new Error('Usage budget exhausted'),
    );

    await expect(
      executeScheduledAgent(task, new AbortController().signal, 'run-1', executionScope),
    ).rejects.toThrow(/budget/i);
    expect(buildServerProviderAdapter).not.toHaveBeenCalled();
  });

  it('skips, rather than crashes, a run for a delinquent enterprise subscription', async () => {
    vi.mocked(SubscriptionService.getSubscription).mockResolvedValueOnce({
      plan_tier: 'enterprise',
      status: 'canceled',
    } as never);

    const result = await executeScheduledAgent(
      task,
      new AbortController().signal,
      'run-skip',
      executionScope,
    );

    expect(result.billingStatus).toBe('subscription_inactive');
    expect(result.text).toContain('Scheduled execution skipped');
    expect(result.cancellation).toEqual({
      reason: 'managed_compute_access_denied',
      code: 'subscription_inactive',
      message: expect.any(String),
    });
    expect(reserveManagedUsageRequest).not.toHaveBeenCalled();
    expect(buildServerProviderAdapter).not.toHaveBeenCalled();
  });

  // WEB-SCHEDULE-RESUME-PLAN-QUOTA-01: a downgrade leaves the newer schedules
  // past the smaller allowance; they are refused before any usage is reserved.
  describe('a plan allowance smaller than the schedules already made', () => {
    const allowance = getPlanMaxScheduledTasks('premium') ?? 0;
    const madeBefore = vi.fn();
    const allowanceDb = createWorkspaceMemberDatabaseFake(ORGANIZATION_ID, {
      query: (async (sql: string, params?: unknown[]) => {
        if (/from scheduled_tasks earlier\b/.test(sql)) return madeBefore(sql, params);
        return /from public\.organization_members\b/.test(sql)
          ? [{ organization_id: ORGANIZATION_ID }]
          : [];
      }) as DatabaseAdapter['query'],
    });

    it('has an allowance to be smaller than', () => {
      expect(allowance).toBeGreaterThan(0);
    });

    it('refuses a schedule made after the allowance was used, without calling a provider', async () => {
      madeBefore.mockResolvedValueOnce([{ count: String(allowance) }]);

      const result = await executeScheduledAgent(task, new AbortController().signal, 'run-over', {
        ...executionScope,
        db: allowanceDb,
      });

      expect(madeBefore).toHaveBeenCalledWith(expect.any(String), ['user-1', task.id]);
      expect(result.cancellation).toEqual({
        reason: 'plan_schedule_limit',
        code: 'schedule_limit_reached',
        message: expect.stringContaining(`up to ${allowance} active scheduled`),
      });
      expect(result.billingStatus).toBe('schedule_limit_reached');
      expect(reserveManagedUsageRequest).not.toHaveBeenCalled();
      expect(buildServerProviderAdapter).not.toHaveBeenCalled();
    });

    it('runs a schedule made inside the allowance', async () => {
      madeBefore.mockResolvedValueOnce([{ count: String(allowance - 1) }]);

      const result = await executeScheduledAgent(task, new AbortController().signal, 'run-within', {
        ...executionScope,
        db: allowanceDb,
      });

      expect(result.cancellation).toBeUndefined();
      expect(result.text).toBe('Completed result');
    });
  });

  it('skips a run, without calling a provider, when the funding organization spend state cannot be read', async () => {
    spendLimit.evaluateSpendLimit.mockResolvedValue({
      allowed: false,
      code: 'unavailable',
      reason: 'Spend state unavailable.',
      state: null,
    });

    const result = await executeScheduledAgent(
      task,
      new AbortController().signal,
      'run-spend',
      executionScope,
    );

    expect(spendLimit.evaluateSpendLimit).toHaveBeenCalledWith(ORGANIZATION_ID);
    expect(result.billingStatus).toBe('billing_unavailable');
    expect(result.cancellation).toEqual({
      reason: 'managed_compute_access_denied',
      code: 'billing_unavailable',
      message: expect.any(String),
    });
    expect(reserveManagedUsageRequest).not.toHaveBeenCalled();
    expect(buildServerProviderAdapter).not.toHaveBeenCalled();
  });

  it('refuses a run whose prompt holds a secret when the workspace blocks secrets, without calling a provider', async () => {
    vi.mocked(resolveSecretHandlingPolicy).mockResolvedValue({
      mode: 'block',
      organizationId: ORGANIZATION_ID,
    });

    const result = await executeScheduledAgent(
      { ...task, prompt: `Deploy with ${STRIPE_KEY}` },
      new AbortController().signal,
      'run-secret',
      executionScope,
    );

    expect(result.cancellation).toMatchObject({
      reason: 'secret_handling_blocked',
      code: 'secret_handling_blocked',
    });
    expect(result.text).not.toContain(STRIPE_KEY);
    expect(result.cancellation?.message).not.toContain(STRIPE_KEY);
    expect(reserveManagedUsageRequest).not.toHaveBeenCalled();
    expect(buildServerProviderAdapter).not.toHaveBeenCalled();
    expect(drainToLlmResponse).not.toHaveBeenCalled();
  });

  it('sends the provider the redacted prompt when the workspace redacts secrets', async () => {
    vi.mocked(resolveSecretHandlingPolicy).mockResolvedValue({
      mode: 'redact',
      organizationId: ORGANIZATION_ID,
    });

    await executeScheduledAgent(
      { ...task, prompt: `Deploy with ${STRIPE_KEY}` },
      new AbortController().signal,
      'run-secret',
      executionScope,
    );

    const sent = JSON.stringify(vi.mocked(openAIWireRequestToChatRequest).mock.calls);
    expect(sent).toContain('Deploy with');
    expect(sent).not.toContain(STRIPE_KEY);
    expect(drainToLlmResponse).toHaveBeenCalledOnce();
  });

  it('leaves the prompt unchanged when the workspace only warns about secrets', async () => {
    await executeScheduledAgent(
      { ...task, prompt: `Deploy with ${STRIPE_KEY}` },
      new AbortController().signal,
      'run-secret',
      executionScope,
    );

    expect(JSON.stringify(vi.mocked(openAIWireRequestToChatRequest).mock.calls)).toContain(
      STRIPE_KEY,
    );
  });

  it('treats an inactive free record as free access, matching the managed chat gate', async () => {
    vi.mocked(SubscriptionService.getSubscription).mockResolvedValueOnce({
      plan_tier: 'free',
      status: 'canceled',
    } as never);

    await expect(
      executeScheduledAgent(task, new AbortController().signal, 'run-1', executionScope),
    ).resolves.toMatchObject({ text: 'Completed result' });
  });

  it('routes, executes, and durably settles actual usage under the run id', async () => {
    const signal = new AbortController().signal;
    const result = await executeScheduledAgent(task, signal, 'run-1', executionScope);

    expect(resolveAutoRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        selection: 'auto-balanced',
        subscriptionTier: 'premium',
        trustMode: 'managed_cloud',
        runtimeProfileId: 'web/cloud-chat',
      }),
    );
    expect(buildServerProviderAdapter).toHaveBeenCalledWith('openai');
    expect(SubscriptionService.getSubscription).toHaveBeenCalledWith(scopedDb, 'user-1');
    expect(fingerprintManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: executionScope.organizationId }),
    );
    expect(reserveManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        db: scopedDb,
        userId: 'user-1',
        idempotencyKey: 'schedule-run:run-1',
        estimatedCostMicrousd: 20_000,
        planTier: 'premium',
        isFlagship: false,
      }),
    );
    expect(markManagedUsageProviderStarted).toHaveBeenCalledOnce();
    expect(finalizeManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'completed', actualCostMicrousd: 30_000 }),
    );
    expect(result).toMatchObject({
      text: 'Completed result',
      model: 'model-key',
      provider: 'openai',
      billingStatus: 'succeeded',
    });
  });

  it('asks the workspace about a run as platform-started work, not as an API client', async () => {
    // WEB-SURFACE-ALLOWLIST-UNKNOWN-01: a workspace client allow-list now
    // refuses `api`, so a scheduled run that called itself one would stop in
    // every workspace that set one. It has no client to judge.
    await executeScheduledAgent(task, new AbortController().signal, 'run-1', executionScope);
    expect(evaluateManagedComputeAccess).toHaveBeenCalledWith(
      scopedDb,
      'user-1',
      expect.anything(),
      'automation',
      { organizationId: executionScope.organizationId },
      'schedules',
    );
  });

  it('tells the preamble which model the route serves and the selection that chose it', async () => {
    const model = getDefaultModelFor('premium', 'chat');
    vi.mocked(resolveAutoRoute).mockReturnValueOnce({
      status: 'selected',
      requestedSelection: 'auto-balanced',
      requestedProfile: 'balanced',
      effectiveProfile: 'balanced',
      taskType: 'general',
      modelKey: model,
      provider: 'openai',
      providerModelId: 'provider-model-id',
      routeId: 'route-1',
      harnessId: 'managed/chat',
      fallbacks: [],
      reason: 'preferred_slot',
    });

    await executeScheduledAgent(
      { ...task, sources: { project: false, memory: false, web: false } },
      new AbortController().signal,
      'run-model',
      executionScope,
    );

    const servingModel = servingModelFor(model, {
      kind: 'picked',
      modelId: task.model ?? '',
    });
    expect(servingModel).toMatchObject({ kind: 'model', choice: { kind: 'auto' } });
    expect(buildCapabilityPreamble).toHaveBeenCalledWith(expect.objectContaining({ servingModel }));
  });

  it('keeps a run started by a Gmail event on providers that do not train on inputs', async () => {
    const providers = ['anthropic', 'openai', 'google', 'xai', 'deepseek', 'mistral'];
    const noTraining = providers.filter(providerKeepsInputsOutOfTraining);
    const training = providers.filter((provider) => !providerKeepsInputsOutOfTraining(provider));
    expect(noTraining.length, 'a provider that keeps inputs out of training').toBeGreaterThan(0);
    expect(training.length, 'a provider that may train on inputs').toBeGreaterThan(0);
    vi.mocked(listAvailableManagedProviderIds).mockReturnValueOnce(new Set(providers));

    await expect(
      scheduledAgentExecutor({ googleUserDataEvent: true })(
        task,
        new AbortController().signal,
        'run-gmail',
        executionScope,
      ),
    ).rejects.toThrow(
      "This run didn't start: it uses Google data, and no model on your plan that keeps it out of training is available right now.",
    );

    expect(resolveAutoRoute).toHaveBeenCalledWith(
      expect.objectContaining({ availableProviderIds: new Set(noTraining) }),
    );
    expect(markManagedUsageProviderStarted).not.toHaveBeenCalled();
  });

  it('refuses a Google-triggered run when no provider keeps inputs out of training', async () => {
    vi.mocked(listAvailableManagedProviderIds).mockReturnValueOnce(
      new Set(['openai', 'google', 'xai'].filter((p) => !providerKeepsInputsOutOfTraining(p))),
    );

    await expect(
      scheduledAgentExecutor({ googleUserDataEvent: true })(
        task,
        new AbortController().signal,
        'run-gmail-none',
        executionScope,
      ),
    ).rejects.toThrow(
      "This run didn't start: it uses Google data, and no model on your plan that keeps it out of training is available right now.",
    );
    expect(resolveAutoRoute).not.toHaveBeenCalled();
  });

  // 5c75ce468f: flagship is the catalog's model-level definition, not a routing slot.
  it('classifies a scheduled flagship route for the rolling flagship ceiling', async () => {
    vi.mocked(isFlagshipModel).mockReturnValueOnce(true);

    await executeScheduledAgent(task, new AbortController().signal, 'run-flagship', executionScope);

    expect(reserveManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({ isFlagship: true }),
    );
  });

  it('settles zero when the catalog prices the usage at nothing', async () => {
    vi.mocked(LLMCostCalculator.calculateCostMicrousd).mockReturnValueOnce(0);

    await executeScheduledAgent(task, new AbortController().signal, 'run-zero', executionScope);

    expect(finalizeManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({ actualCostMicrousd: 0, outcome: 'completed' }),
    );
  });

  it('releases a reservation when provider execution fails', async () => {
    vi.mocked(drainToLlmResponse).mockRejectedValueOnce(new Error('provider unavailable'));

    await expect(
      executeScheduledAgent(task, new AbortController().signal, 'run-failed', executionScope),
    ).rejects.toThrow(/provider unavailable/i);
    expect(finalizeManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
    );
    expect(finalizeManagedUsageRequest).not.toHaveBeenCalledWith(
      expect.objectContaining({ absorbedProviderCostMicrousd: expect.anything() }),
    );
  });

  it('books an estimate for a call we left before its first word, and charges nothing', async () => {
    vi.mocked(drainToLlmResponse).mockRejectedValueOnce(
      Object.assign(new Error('out of time'), { name: 'TimeoutError' }),
    );

    await expect(
      executeScheduledAgent(task, new AbortController().signal, 'run-left', executionScope),
    ).rejects.toThrow(/out of time/i);
    expect(finalizeManagedUsageRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failed',
        actualCostMicrousd: 0,
        absorbedProviderCostMicrousd: expect.any(Number),
      }),
    );
  });
});

vi.mock('@/lib/server/neon-db', async () => {
  const { createDatabaseAdapterFake } = await import('@/test/database-adapter-fake');
  const privilegedDb = createDatabaseAdapterFake();
  return {
    getNeonDb: () => privilegedDb,
    getStripeWebhookDb: () => {
      throw new Error('Unexpected Stripe webhook database access');
    },
  };
});
