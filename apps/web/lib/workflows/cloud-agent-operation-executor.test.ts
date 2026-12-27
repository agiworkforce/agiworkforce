import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { FatalError, RetryableError } from 'workflow';

vi.mock('server-only', () => ({}));

const receiptMocks = vi.hoisted(() => ({
  claim: vi.fn(),
  complete: vi.fn(),
  fail: vi.fn(),
  renew: vi.fn(),
  reconcile: vi.fn(),
}));

vi.mock('@/lib/services/cloud-agent-execution-service', async () => {
  const actual = await vi.importActual<ImportedModule0>(
    '@/lib/services/cloud-agent-execution-service',
  );
  return {
    ...actual,
    claimCloudAgentExecutionOperation: receiptMocks.claim,
    completeCloudAgentExecutionOperation: receiptMocks.complete,
    failCloudAgentExecutionOperation: receiptMocks.fail,
    renewCloudAgentExecutionOperationLease: receiptMocks.renew,
    reconcileCloudAgentExecutionOperation: receiptMocks.reconcile,
    fingerprintCloudAgentOperation: () => 'a'.repeat(64),
  };
});

const budgetMocks = vi.hoisted(() => ({ authorize: vi.fn() }));

vi.mock('@/lib/services/cloud-agent-budget', () => ({
  authorizeCloudAgentOperation: budgetMocks.authorize,
}));

import { OPERATION_LEASE_RENEWAL_INTERVAL_SECONDS } from '@/lib/services/cloud-agent-execution-service';
import { executeCloudAgentOperation } from './cloud-agent-operation-executor';

const db = {} as never;
const ResultSchema = z.object({ answer: z.number() }).strict();

describe('durable cloud agent operation executor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    receiptMocks.renew.mockResolvedValue(true);
    budgetMocks.authorize.mockResolvedValue({ allowed: true });
  });

  it('refuses a newly claimed operation the run budget will not pay for, and records why', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'acquired',
      operationId: '0190a000-0000-7000-8000-000000000002',
      leaseToken: '0190a000-0000-7000-8000-000000000003',
      attempt: 1,
    });
    receiptMocks.fail.mockResolvedValue({ status: 'failed' });
    budgetMocks.authorize.mockResolvedValue({
      allowed: false,
      refusal: {
        code: 'run_cost_cap',
        message: 'This run reached its spend limit of 4,000 credits.',
      },
    });
    const execute = vi.fn();

    await expect(
      executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'provider:1',
        operationKind: 'provider',
        retrySafety: 'unsafe',
        payload: { model: 'test' },
        resultSchema: ResultSchema,
        execute,
      }),
    ).rejects.toBeInstanceOf(FatalError);

    expect(execute).not.toHaveBeenCalled();
    expect(receiptMocks.fail).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        error: expect.objectContaining({ code: 'run_cost_cap' }),
      }),
    );
  });

  it('replays a completed receipt without asking the budget to pay again', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'completed',
      result: { answer: 7 },
      usage: null,
    });

    await expect(
      executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'provider:1',
        operationKind: 'provider',
        retrySafety: 'unsafe',
        payload: { model: 'test' },
        resultSchema: ResultSchema,
        execute: vi.fn(),
      }),
    ).resolves.toEqual({ answer: 7 });

    expect(budgetMocks.authorize).not.toHaveBeenCalled();
  });

  it('records a newly acquired result with billing-scoped usage', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'acquired',
      operationId: '0190a000-0000-7000-8000-000000000002',
      leaseToken: '0190a000-0000-7000-8000-000000000003',
      attempt: 1,
    });
    receiptMocks.complete.mockResolvedValue({ status: 'completed' });
    const execute = vi.fn().mockResolvedValue({ answer: 42 });

    await expect(
      executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'provider:1',
        operationKind: 'provider',
        retrySafety: 'unsafe',
        payload: { model: 'test' },
        resultSchema: ResultSchema,
        execute,
        usage: () => ({ inputTokens: 10, outputTokens: 2 }),
      }),
    ).resolves.toEqual({ answer: 42 });

    expect(receiptMocks.complete).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        result: { answer: 42 },
        usage: {
          billingIdempotencyKey: 'agi.chat.web.request-1',
          inputTokens: 10,
          outputTokens: 2,
        },
      }),
    );
  });

  it('settles a result a tool filled with characters a jsonb column refuses', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'acquired',
      operationId: '0190a000-0000-7000-8000-000000000002',
      leaseToken: '0190a000-0000-7000-8000-000000000003',
      attempt: 1,
    });
    receiptMocks.complete.mockResolvedValue({ status: 'completed' });

    const result = await executeCloudAgentOperation(db, {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      billingIdempotencyKey: 'agi.chat.web.request-1',
      operationKey: 'tool:1',
      operationKind: 'tool',
      retrySafety: 'unsafe',
      payload: { path: 'notes.txt' },
      resultSchema: z.object({ content: z.string() }),
      execute: async () => ({ content: 'a\u0000b\ud800c' }),
    });

    expect(result).toEqual({ content: 'ab\ufffdc' });
    expect(receiptMocks.complete).toHaveBeenCalledWith(db, expect.objectContaining({ result }));
  });

  it('stores failed usage once and replays its failure without another provider call', async () => {
    const failure = new Error('interrupted provider stream');
    const spent = { providerCalls: 1, inputTokens: 14, outputTokens: 9 };
    receiptMocks.claim
      .mockResolvedValueOnce({
        disposition: 'acquired',
        operationId: '0190a000-0000-7000-8000-000000000002',
        leaseToken: '0190a000-0000-7000-8000-000000000003',
        attempt: 1,
      })
      .mockResolvedValueOnce({
        disposition: 'failed',
        error: { name: failure.name, message: failure.message },
        usage: spent,
      });
    receiptMocks.fail.mockResolvedValue({ status: 'failed' });
    const execute = vi.fn().mockRejectedValue(failure);
    const failureUsage = vi.fn((error: unknown) => (error === failure ? spent : null));
    const input = {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      billingIdempotencyKey: 'agi.chat.web.request-1',
      operationKey: 'provider:2',
      operationKind: 'provider' as const,
      retrySafety: 'unsafe' as const,
      payload: {},
      resultSchema: ResultSchema,
      execute,
      failureUsage,
    };
    await expect(executeCloudAgentOperation(db, input)).rejects.toThrow(failure.message);
    await expect(executeCloudAgentOperation(db, input)).rejects.toThrow(failure.message);
    expect(execute).toHaveBeenCalledOnce();
    expect(failureUsage).toHaveBeenCalledOnce();
    expect(receiptMocks.fail).toHaveBeenCalledOnce();
    expect(receiptMocks.fail).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        usage: { billingIdempotencyKey: input.billingIdempotencyKey, ...spent },
      }),
    );
  });

  it('renews the lease while a long-running execute call is still in flight', async () => {
    vi.useFakeTimers();
    try {
      receiptMocks.claim.mockResolvedValue({
        disposition: 'acquired',
        operationId: '0190a000-0000-7000-8000-000000000002',
        leaseToken: '0190a000-0000-7000-8000-000000000003',
        attempt: 1,
      });
      receiptMocks.complete.mockResolvedValue({ status: 'completed' });

      let resolveExecute!: (value: { answer: number }) => void;
      const execute = vi.fn(
        () =>
          new Promise<{ answer: number }>((resolve) => {
            resolveExecute = resolve;
          }),
      );

      const pending = executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'provider:1',
        operationKind: 'provider',
        retrySafety: 'unsafe',
        payload: { model: 'test' },
        resultSchema: ResultSchema,
        execute,
      });

      await vi.advanceTimersByTimeAsync(OPERATION_LEASE_RENEWAL_INTERVAL_SECONDS * 1000);
      expect(receiptMocks.renew).toHaveBeenCalledWith(db, {
        userId: 'user-1',
        operationId: '0190a000-0000-7000-8000-000000000002',
        leaseToken: '0190a000-0000-7000-8000-000000000003',
      });

      resolveExecute({ answer: 42 });
      await expect(pending).resolves.toEqual({ answer: 42 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops renewing the lease once the operation settles', async () => {
    vi.useFakeTimers();
    try {
      receiptMocks.claim.mockResolvedValue({
        disposition: 'acquired',
        operationId: '0190a000-0000-7000-8000-000000000002',
        leaseToken: '0190a000-0000-7000-8000-000000000003',
        attempt: 1,
      });
      receiptMocks.complete.mockResolvedValue({ status: 'completed' });

      await executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'provider:1',
        operationKind: 'provider',
        retrySafety: 'unsafe',
        payload: { model: 'test' },
        resultSchema: ResultSchema,
        execute: vi.fn().mockResolvedValue({ answer: 42 }),
      });
      receiptMocks.renew.mockClear();

      await vi.advanceTimersByTimeAsync(OPERATION_LEASE_RENEWAL_INTERVAL_SECONDS * 1000 * 2);
      expect(receiptMocks.renew).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('replays a completed result without repeating the operation', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'completed',
      result: { answer: 7 },
      usage: null,
    });
    const execute = vi.fn();

    await expect(
      executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'provider:1',
        operationKind: 'provider',
        retrySafety: 'unsafe',
        payload: { model: 'test' },
        resultSchema: ResultSchema,
        execute,
      }),
    ).resolves.toEqual({ answer: 7 });
    expect(execute).not.toHaveBeenCalled();
  });

  it('signals a retry while another workflow step owns the receipt', async () => {
    receiptMocks.claim.mockResolvedValue({ disposition: 'in_progress' });

    await expect(
      executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'tool:call-1',
        operationKind: 'tool',
        retrySafety: 'unsafe',
        payload: {},
        resultSchema: ResultSchema,
        execute: vi.fn(),
      }),
    ).rejects.toBeInstanceOf(RetryableError);
  });

  it('ends the run terminal once the replay attempt cap has failed the operation closed', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'failed',
      error: { code: 'operation_replay_limit_exceeded', message: 'exceeded' },
    });

    await expect(
      executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'tool:call-1',
        operationKind: 'tool',
        retrySafety: 'safe',
        payload: {},
        resultSchema: ResultSchema,
        execute: vi.fn(),
      }),
    ).rejects.toBeInstanceOf(FatalError);
  });

  /**
   * A recorded provider failure is that ATTEMPT's failure, not the turn's.
   *
   * The tool loop rotated past it on the live run; a replay that raises a
   * `FatalError` instead ends the turn on a failure the run had already routed
   * around, so the classification has to survive the receipt and come back on
   * an ordinary error the loop can classify again.
   */
  it('replays a recorded provider failure as the attempt failure that rotated', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'failed',
      error: { name: 'Error', message: 'This request could not be completed', status: 400 },
    });

    const rejection = await executeCloudAgentOperation(db, {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      billingIdempotencyKey: 'agi.chat.web.request-1',
      operationKey: 'provider:1',
      operationKind: 'provider',
      retrySafety: 'unsafe',
      payload: {},
      resultSchema: ResultSchema,
      execute: vi.fn(),
    }).catch((error: unknown) => error);

    expect(rejection).toBeInstanceOf(Error);
    expect(rejection).not.toBeInstanceOf(FatalError);
    expect(rejection).toMatchObject({
      message: 'This request could not be completed',
      status: 400,
    });
  });

  it('replays an adapter-carried category without reclassifying an opaque message', async () => {
    const classification = {
      category: 'server_overload',
      code: 'provider_busy',
      retryable: true,
      fallbackable: true,
    };
    receiptMocks.claim.mockResolvedValue({
      disposition: 'failed',
      error: { name: 'Error', message: 'Request failed', classification },
    });

    const rejection = await executeCloudAgentOperation(db, {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      billingIdempotencyKey: 'agi.chat.web.request-1',
      operationKey: 'provider:1',
      operationKind: 'provider',
      retrySafety: 'unsafe',
      payload: {},
      resultSchema: ResultSchema,
      execute: vi.fn(),
    }).catch((error: unknown) => error);

    expect(rejection).toMatchObject({ classification });
  });

  it('keeps the replay cap fatal even on a provider operation', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'failed',
      error: { code: 'operation_replay_limit_exceeded', message: 'exceeded' },
    });

    await expect(
      executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'provider:1',
        operationKind: 'provider',
        retrySafety: 'unsafe',
        payload: {},
        resultSchema: ResultSchema,
        execute: vi.fn(),
      }),
    ).rejects.toBeInstanceOf(FatalError);
  });

  it('keeps the upstream status on a summarised provider failure receipt', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'acquired',
      operationId: '0190a000-0000-7000-8000-000000000002',
      leaseToken: '0190a000-0000-7000-8000-000000000003',
      attempt: 1,
    });
    receiptMocks.fail.mockResolvedValue(undefined);

    const rejection = await executeCloudAgentOperation(db, {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      billingIdempotencyKey: 'agi.chat.web.request-1',
      operationKey: 'provider:1',
      operationKind: 'provider',
      retrySafety: 'unsafe',
      payload: {},
      resultSchema: ResultSchema,
      execute: vi
        .fn()
        .mockRejectedValue(Object.assign(new Error('503 {"error":"no supply"}'), { status: 503 })),
    }).catch((error: unknown) => error);

    // The prose is replaced, the class is not: a 503 rotates and a summary with
    // no status does not.
    expect(rejection).toMatchObject({ status: 503 });
    expect(receiptMocks.fail).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ error: expect.objectContaining({ status: 503 }) }),
    );
  });

  it('persists an adapter-carried category in a failed provider receipt', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'acquired',
      operationId: '0190a000-0000-7000-8000-000000000002',
      leaseToken: '0190a000-0000-7000-8000-000000000003',
      attempt: 1,
    });
    receiptMocks.fail.mockResolvedValue(undefined);
    const classification = {
      category: 'server_overload',
      code: 'provider_busy',
      retryable: true,
      fallbackable: true,
    };

    await executeCloudAgentOperation(db, {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      billingIdempotencyKey: 'agi.chat.web.request-1',
      operationKey: 'provider:1',
      operationKind: 'provider',
      retrySafety: 'unsafe',
      payload: {},
      resultSchema: ResultSchema,
      execute: vi
        .fn()
        .mockRejectedValue(Object.assign(new Error('Request failed'), { classification })),
    }).catch(() => undefined);

    expect(receiptMocks.fail).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ error: expect.objectContaining({ classification }) }),
    );
  });

  it('fails closed when an unsafe operation outcome cannot be proven', async () => {
    receiptMocks.claim.mockResolvedValue({ disposition: 'outcome_unknown' });

    await expect(
      executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'provider:1',
        operationKind: 'provider',
        retrySafety: 'unsafe',
        payload: {},
        resultSchema: ResultSchema,
        execute: vi.fn(),
      }),
    ).rejects.toBeInstanceOf(FatalError);
    expect(receiptMocks.reconcile).not.toHaveBeenCalled();
  });

  describe('naming the tool to the receipt store', () => {
    // WEB-PLACES-CONTENT-IN-AGENT-RUN-STORES-01: the store reduces a Places tool's result by tool
    // name, because a result can arrive with no card to recognise it by.
    const toolOperation = {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      billingIdempotencyKey: 'agi.chat.web.request-1',
      operationKey: 'tool:call-1',
      operationKind: 'tool' as const,
      retrySafety: 'unsafe' as const,
      payload: {},
      resultSchema: ResultSchema,
    };

    it('passes the tool name when it completes the operation', async () => {
      receiptMocks.claim.mockResolvedValue({
        disposition: 'acquired',
        operationId: '0190a000-0000-7000-8000-000000000002',
        leaseToken: '0190a000-0000-7000-8000-000000000003',
        attempt: 1,
      });
      receiptMocks.complete.mockResolvedValue({ status: 'completed' });

      await executeCloudAgentOperation(db, {
        ...toolOperation,
        toolName: 'search_places',
        execute: vi.fn().mockResolvedValue({ answer: 1 }),
      });

      expect(receiptMocks.complete).toHaveBeenCalledWith(
        db,
        expect.objectContaining({ toolName: 'search_places' }),
      );
    });

    it('passes the tool name when it settles an outcome that was never observed', async () => {
      receiptMocks.claim.mockResolvedValue({ disposition: 'outcome_unknown' });

      await executeCloudAgentOperation(db, {
        ...toolOperation,
        toolName: 'plan_itinerary',
        execute: vi.fn(),
        reconcile: vi.fn().mockResolvedValue({ outcome: 'completed', result: { answer: 7 } }),
      });

      expect(receiptMocks.reconcile).toHaveBeenCalledWith(
        db,
        expect.objectContaining({ toolName: 'plan_itinerary' }),
      );
    });

    it('names no tool for an operation that is not a named tool call', async () => {
      receiptMocks.claim.mockResolvedValue({
        disposition: 'acquired',
        operationId: '0190a000-0000-7000-8000-000000000002',
        leaseToken: '0190a000-0000-7000-8000-000000000003',
        attempt: 1,
      });
      receiptMocks.complete.mockResolvedValue({ status: 'completed' });

      await executeCloudAgentOperation(db, {
        ...toolOperation,
        operationKind: 'provider',
        execute: vi.fn().mockResolvedValue({ answer: 1 }),
      });

      expect(receiptMocks.complete.mock.calls[0]?.[1]).not.toHaveProperty('toolName');
    });
  });

  describe('reconciling an outcome that was never observed', () => {
    const unknownOperation = {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      billingIdempotencyKey: 'agi.chat.web.request-1',
      operationKey: 'tool:post-comment:1',
      operationKind: 'tool' as const,
      retrySafety: 'unsafe' as const,
      payload: {},
      resultSchema: ResultSchema,
    };

    beforeEach(() => {
      receiptMocks.claim.mockResolvedValue({ disposition: 'outcome_unknown' });
    });

    it('returns the observed result and settles the receipt without repeating the write', async () => {
      const execute = vi.fn();
      const reconcile = vi.fn().mockResolvedValue({ outcome: 'completed', result: { answer: 7 } });

      await expect(
        executeCloudAgentOperation(db, { ...unknownOperation, execute, reconcile }),
      ).resolves.toEqual({ answer: 7 });

      expect(execute).not.toHaveBeenCalled();
      expect(receiptMocks.reconcile).toHaveBeenCalledWith(
        db,
        expect.objectContaining({
          operationKey: 'tool:post-comment:1',
          observed: { outcome: 'completed', result: { answer: 7 } },
        }),
      );
    });

    it('settles an observed failure as a failure and reports its reason', async () => {
      const reconcile = vi
        .fn()
        .mockResolvedValue({ outcome: 'failed', message: 'The comment was never created.' });

      await expect(
        executeCloudAgentOperation(db, { ...unknownOperation, execute: vi.fn(), reconcile }),
      ).rejects.toThrow('The comment was never created.');

      expect(receiptMocks.reconcile).toHaveBeenCalledWith(
        db,
        expect.objectContaining({
          observed: {
            outcome: 'failed',
            error: expect.objectContaining({ message: 'The comment was never created.' }),
          },
        }),
      );
    });

    it('leaves the step unresolved when the probe cannot tell either', async () => {
      const reconcile = vi.fn().mockResolvedValue({ outcome: 'unknown' });

      await expect(
        executeCloudAgentOperation(db, { ...unknownOperation, execute: vi.fn(), reconcile }),
      ).rejects.toBeInstanceOf(FatalError);
      expect(receiptMocks.reconcile).not.toHaveBeenCalled();
    });

    it('leaves the step unresolved when the probe itself fails', async () => {
      const reconcile = vi.fn().mockRejectedValue(new Error('the connector is unreachable'));

      await expect(
        executeCloudAgentOperation(db, { ...unknownOperation, execute: vi.fn(), reconcile }),
      ).rejects.toBeInstanceOf(FatalError);
      expect(receiptMocks.reconcile).not.toHaveBeenCalled();
    });

    it('refuses a probe result its own contract rejects', async () => {
      const reconcile = vi
        .fn()
        .mockResolvedValue({ outcome: 'completed', result: { answer: 'no' } });

      await expect(
        executeCloudAgentOperation(db, { ...unknownOperation, execute: vi.fn(), reconcile }),
      ).rejects.toThrow();
      expect(receiptMocks.reconcile).not.toHaveBeenCalled();
    });
  });

  it('leaves the lease active when the external result cannot be durably recorded', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'acquired',
      operationId: '0190a000-0000-7000-8000-000000000002',
      leaseToken: '0190a000-0000-7000-8000-000000000003',
      attempt: 1,
    });
    receiptMocks.complete.mockRejectedValue(new Error('database unavailable'));

    await expect(
      executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'provider:1',
        operationKind: 'provider',
        retrySafety: 'unsafe',
        payload: {},
        resultSchema: ResultSchema,
        execute: vi.fn().mockResolvedValue({ answer: 42 }),
      }),
    ).rejects.toThrow('database unavailable');
    expect(receiptMocks.fail).not.toHaveBeenCalled();
  });

  it('replaces a raw provider JSON error body with a summary before recording or rethrowing it', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'acquired',
      operationId: '0190a000-0000-7000-8000-000000000002',
      leaseToken: '0190a000-0000-7000-8000-000000000003',
      attempt: 1,
    });
    receiptMocks.fail.mockResolvedValue(undefined);
    const rawProviderError = new Error(
      '400 {"type":"error","error":{"type":"invalid_request_error","message":"bad request"}}',
    );

    const rejection = await executeCloudAgentOperation(db, {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      billingIdempotencyKey: 'agi.chat.web.request-1',
      operationKey: 'provider:1',
      operationKind: 'provider',
      retrySafety: 'unsafe',
      payload: {},
      resultSchema: ResultSchema,
      execute: vi.fn().mockRejectedValue(rawProviderError),
    }).catch((error: unknown) => error);

    expect(rejection).toBeInstanceOf(Error);
    expect((rejection as Error).message).not.toContain('"type":"error"');
    expect((rejection as Error).cause).toBe(rawProviderError);
    expect(receiptMocks.fail).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        error: expect.objectContaining({
          message: (rejection as Error).message,
        }),
      }),
    );
  });

  it('names a contract violation as one instead of blaming the external response', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'acquired',
      operationId: '0190a000-0000-7000-8000-000000000002',
      leaseToken: '0190a000-0000-7000-8000-000000000003',
      attempt: 1,
    });
    receiptMocks.fail.mockResolvedValue(undefined);

    const rejection = await executeCloudAgentOperation(db, {
      userId: 'user-1',
      runId: '0190a000-0000-7000-8000-000000000001',
      billingIdempotencyKey: 'agi.chat.web.request-1',
      operationKey: 'provider:1',
      operationKind: 'provider',
      retrySafety: 'unsafe',
      payload: {},
      resultSchema: ResultSchema,
      execute: vi.fn().mockResolvedValue({ answer: 'not-a-number' }),
    }).catch((error: unknown) => error);

    expect(rejection).toBeInstanceOf(Error);
    expect((rejection as Error).message.startsWith('[')).toBe(false);
    expect((rejection as Error).message).toContain('did not match what AGI expects');
    expect((rejection as Error).message).not.toContain('could not summarize');
  });

  it('keeps a human-authored failure message unchanged', async () => {
    receiptMocks.claim.mockResolvedValue({
      disposition: 'acquired',
      operationId: '0190a000-0000-7000-8000-000000000002',
      leaseToken: '0190a000-0000-7000-8000-000000000003',
      attempt: 1,
    });
    receiptMocks.fail.mockResolvedValue(undefined);

    await expect(
      executeCloudAgentOperation(db, {
        userId: 'user-1',
        runId: '0190a000-0000-7000-8000-000000000001',
        billingIdempotencyKey: 'agi.chat.web.request-1',
        operationKey: 'provider:1',
        operationKind: 'provider',
        retrySafety: 'unsafe',
        payload: {},
        resultSchema: ResultSchema,
        execute: vi.fn().mockRejectedValue(new Error('Model is overloaded')),
      }),
    ).rejects.toThrow('Model is overloaded');
    expect(receiptMocks.fail).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        error: expect.objectContaining({ message: 'Model is overloaded' }),
      }),
    );
  });
});

type ImportedModule0 = typeof import('@/lib/services/cloud-agent-execution-service');
