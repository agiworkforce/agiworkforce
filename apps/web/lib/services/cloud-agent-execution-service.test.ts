import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import {
  GOOGLE_MAPS_ATTRIBUTION,
  GOOGLE_PLACES_PROVIDER_ID,
  listCanonicalModels,
} from '@agiworkforce/types';
import { cloudAgentOperationResultForStorage } from '@/lib/places/agent-run-storage';
import { buildPlacesCard } from '@/lib/places/places-card';
import { calculateObservedProviderUsageCostDollars } from './managed-usage-accounting-service';
import { LLMCostCalculator } from './llm-cost-calculator';
import {
  CloudAgentExecutionConflictError,
  DEAD_HOLDER_SILENCE_MS,
  OPERATION_LEASE_RENEWAL_INTERVAL_SECONDS,
  attachCloudAgentWorkflow,
  claimCloudAgentExecutionOperation,
  completeCloudAgentExecutionOperation,
  getCloudAgentExecutionUsage,
  reconcileCloudAgentExecutionOperation,
  renewCloudAgentExecutionOperationLease,
  summarizeCloudAgentRunOutcome,
} from './cloud-agent-execution-service';

const RUN_ID = '0190a000-0000-7000-8000-000000000001';
const OPERATION_ID = '0190a000-0000-7000-8000-000000000002';
const LEASE_TOKEN = '0190a000-0000-7000-8000-000000000003';
const INPUT_HASH = 'a'.repeat(64);
const TIERED_MODEL = (() => {
  const candidate = listCanonicalModels().find(
    (model) => (model.inputTokenPricingTiers?.length ?? 0) > 0,
  );
  const firstTier = candidate?.inputTokenPricingTiers?.[0];
  if (!candidate || !firstTier) throw new Error('Expected a catalog tiered-pricing fixture');
  return { ...candidate, firstTier };
})();

const RUNNING_ROW = {
  id: OPERATION_ID,
  run_id: RUN_ID,
  user_id: 'user-1',
  operation_key: 'provider:1',
  operation_kind: 'provider',
  input_hash: INPUT_HASH,
  retry_safety: 'unsafe',
  status: 'running',
  attempt: 1,
  lease_token: LEASE_TOKEN,
  lease_expires_at: '2026-07-17T20:15:00.000Z',
  result: null,
  usage: null,
  error: null,
  completed_at: null,
  created_at: '2026-07-17T20:00:00.000Z',
  updated_at: '2026-07-17T20:00:00.000Z',
};

function database(): DatabaseAdapter {
  const db = {
    query: vi.fn(),
    execute: vi.fn(),
    transaction: vi.fn(),
    withUser: vi.fn(),
    dispose: vi.fn(),
  };
  db.transaction.mockImplementation(async (fn: (tx: DatabaseAdapter) => Promise<unknown>) =>
    fn(db as unknown as DatabaseAdapter),
  );
  return db as unknown as DatabaseAdapter;
}

describe('cloud agent execution service', () => {
  let db: DatabaseAdapter;

  beforeEach(() => {
    db = database();
  });

  it('replaces the active Vercel Workflow id when an owned run resumes', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([{ id: RUN_ID }]);

    await attachCloudAgentWorkflow(db, {
      userId: 'user-1',
      runId: RUN_ID,
      workflowRunId: 'wrun_123',
    });

    expect(db.query).toHaveBeenCalledWith(
      expect.not.stringMatching(/coalesce\s*\(\s*workflow_run_id/i),
      [RUN_ID, 'user-1', 'wrun_123'],
    );
  });

  it('acquires a new operation under a bounded lease', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([]).mockResolvedValueOnce([RUNNING_ROW]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'provider:1',
      operationKind: 'provider',
      inputHash: INPUT_HASH,
      retrySafety: 'unsafe',
      leaseSeconds: 240,
    });

    expect(claim).toMatchObject({ disposition: 'acquired', leaseToken: LEASE_TOKEN });
    expect(db.query).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/insert into public\.cloud_agent_execution_operations/i),
      expect.arrayContaining([RUN_ID, 'user-1', 'provider:1', 'provider', INPUT_HASH, 'unsafe']),
    );
  });

  it('normalizes PostgreSQL Date timestamps on acquired operations', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          lease_expires_at: new Date(RUNNING_ROW.lease_expires_at),
          created_at: new Date(RUNNING_ROW.created_at),
          updated_at: new Date(RUNNING_ROW.updated_at),
        },
      ]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'provider:1',
      operationKind: 'provider',
      inputHash: INPUT_HASH,
      retrySafety: 'unsafe',
      leaseSeconds: 240,
    });

    expect(claim).toMatchObject({ disposition: 'acquired', leaseToken: LEASE_TOKEN });
  });

  it('replays a completed receipt without reacquiring or repeating the side effect', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      {
        ...RUNNING_ROW,
        status: 'completed',
        result: { finishReason: 'stop' },
        usage: { providerCalls: 1, inputTokens: 10, outputTokens: 2 },
        lease_token: null,
        lease_expires_at: null,
        completed_at: '2026-07-17T20:01:00.000Z',
      },
    ]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'provider:1',
      operationKind: 'provider',
      inputHash: INPUT_HASH,
      retrySafety: 'unsafe',
    });

    expect(claim).toEqual({
      disposition: 'completed',
      result: { finishReason: 'stop' },
      usage: { providerCalls: 1, inputTokens: 10, outputTokens: 2 },
    });
    expect(db.query).toHaveBeenCalledOnce();
  });

  it('reports an active lease as in progress instead of racing another attempt', async () => {
    // `updated_at` is the last heartbeat: a claimant that is genuinely running
    // has renewed within the last interval, which is what distinguishes it from
    // a killed process whose lease has simply not expired yet.
    vi.mocked(db.query).mockResolvedValueOnce([
      { ...RUNNING_ROW, updated_at: '2026-07-17T20:09:30.000Z' },
    ]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'provider:1',
      operationKind: 'provider',
      inputHash: INPUT_HASH,
      retrySafety: 'unsafe',
      now: new Date('2026-07-17T20:10:00.000Z'),
    });

    expect(claim).toEqual({ disposition: 'in_progress' });
    expect(db.query).toHaveBeenCalledOnce();
  });

  it('reacquires an expired safe operation', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          operation_key: 'tool:call-1',
          operation_kind: 'tool',
          retry_safety: 'safe',
          lease_expires_at: '2026-07-17T20:05:00.000Z',
        },
      ])
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          operation_key: 'tool:call-1',
          operation_kind: 'tool',
          retry_safety: 'safe',
          attempt: 2,
        },
      ]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'tool:call-1',
      operationKind: 'tool',
      inputHash: INPUT_HASH,
      retrySafety: 'safe',
      now: new Date('2026-07-17T20:10:00.000Z'),
    });

    expect(claim).toMatchObject({ disposition: 'acquired', attempt: 2 });
    expect(db.query).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/attempt = attempt \+ 1/i),
      expect.arrayContaining([OPERATION_ID, 'user-1']),
    );
  });

  it('marks an expired unsafe operation outcome unknown instead of executing it again', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce([{ ...RUNNING_ROW, lease_expires_at: '2026-07-17T20:05:00.000Z' }])
      .mockResolvedValueOnce([{ ...RUNNING_ROW, status: 'outcome_unknown' }]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'provider:1',
      operationKind: 'provider',
      inputHash: INPUT_HASH,
      retrySafety: 'unsafe',
      now: new Date('2026-07-17T20:10:00.000Z'),
    });

    expect(claim).toEqual({ disposition: 'outcome_unknown' });
    expect(db.query).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/status = 'outcome_unknown'/i),
      expect.arrayContaining([OPERATION_ID, 'user-1']),
    );
  });

  it('reacquires a stale safe operation lease within the replay attempt limit', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          operation_key: 'tool:call-1',
          operation_kind: 'tool',
          retry_safety: 'safe',
          attempt: 4,
          lease_expires_at: '2026-07-17T20:05:00.000Z',
        },
      ])
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          operation_key: 'tool:call-1',
          operation_kind: 'tool',
          retry_safety: 'safe',
          attempt: 5,
        },
      ]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'tool:call-1',
      operationKind: 'tool',
      inputHash: INPUT_HASH,
      retrySafety: 'safe',
      now: new Date('2026-07-17T20:10:00.000Z'),
    });

    expect(claim).toMatchObject({ disposition: 'acquired', attempt: 5 });
  });

  it('fails a safe operation closed once its stale lease exceeds the replay attempt limit', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          operation_key: 'tool:call-1',
          operation_kind: 'tool',
          retry_safety: 'safe',
          attempt: 5,
          lease_expires_at: '2026-07-17T20:05:00.000Z',
        },
      ])
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          operation_key: 'tool:call-1',
          operation_kind: 'tool',
          retry_safety: 'safe',
          status: 'failed',
          attempt: 5,
          lease_token: null,
          lease_expires_at: null,
          error: { code: 'operation_replay_limit_exceeded', message: 'exceeded' },
        },
      ]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'tool:call-1',
      operationKind: 'tool',
      inputHash: INPUT_HASH,
      retrySafety: 'safe',
      now: new Date('2026-07-17T20:10:00.000Z'),
    });

    expect(claim).toMatchObject({
      disposition: 'failed',
      error: { code: 'operation_replay_limit_exceeded' },
    });
    expect(db.query).toHaveBeenNthCalledWith(2, expect.stringMatching(/status = 'failed'/i), [
      OPERATION_ID,
      'user-1',
      'operation_replay_limit_exceeded',
      'The durable operation exceeded its maximum replay attempts.',
      600,
    ]);
    expect(db.query).not.toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/attempt = attempt \+ 1/i),
      expect.anything(),
    );
  });

  it('keeps a heartbeat-renewed lease waiting instead of reclaiming it as stale', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      {
        ...RUNNING_ROW,
        lease_expires_at: '2026-07-17T20:20:00.000Z',
        updated_at: '2026-07-17T20:09:45.000Z',
      },
    ]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'provider:1',
      operationKind: 'provider',
      inputHash: INPUT_HASH,
      retrySafety: 'unsafe',
      now: new Date('2026-07-17T20:10:00.000Z'),
    });

    expect(claim).toEqual({ disposition: 'in_progress' });
    expect(db.query).toHaveBeenCalledOnce();
  });

  /**
   * The founder's 2026-09-07 turn: the workflow invocation holding this
   * operation was killed by the platform at its 800 s limit, so the heartbeat
   * stopped, but the lease it last wrote was still valid for minutes. Every
   * replay arriving inside that window was answered in_progress, which counts
   * no attempt, so the replay ceiling was never approached and nine runs sat in
   * running for days.
   */
  it('reclaims a lease whose holder stopped heartbeating, rather than sheltering a dead process', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          operation_key: 'tool:call-1',
          operation_kind: 'tool',
          retry_safety: 'safe',
          lease_expires_at: '2026-07-17T20:20:00.000Z',
          updated_at: '2026-07-17T20:00:00.000Z',
        },
      ])
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          operation_key: 'tool:call-1',
          operation_kind: 'tool',
          retry_safety: 'safe',
          attempt: 2,
          lease_expires_at: '2026-07-17T20:25:00.000Z',
          updated_at: '2026-07-17T20:10:00.000Z',
        },
      ]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'tool:call-1',
      operationKind: 'tool',
      inputHash: INPUT_HASH,
      retrySafety: 'safe',
      now: new Date('2026-07-17T20:10:00.000Z'),
    });

    expect(claim).toMatchObject({ disposition: 'acquired', attempt: 2 });
    expect(db.query).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/attempt = attempt \+ 1/i),
      expect.anything(),
    );
  });

  it('ends an unsafe operation whose holder died, instead of replaying it forever', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          lease_expires_at: '2026-07-17T20:20:00.000Z',
          updated_at: '2026-07-17T20:00:00.000Z',
        },
      ])
      .mockResolvedValueOnce([{ ...RUNNING_ROW, status: 'outcome_unknown' }]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'provider:1',
      operationKind: 'provider',
      inputHash: INPUT_HASH,
      retrySafety: 'unsafe',
      now: new Date('2026-07-17T20:10:00.000Z'),
    });

    expect(claim).toEqual({ disposition: 'outcome_unknown' });
  });

  it('calls a holder dead after three missed renewals, not sooner', () => {
    expect(DEAD_HOLDER_SILENCE_MS).toBe(OPERATION_LEASE_RENEWAL_INTERVAL_SECONDS * 3 * 1_000);
  });

  /**
   * The unsafe branch used to sit above the replay ceiling, so the ceiling
   * governed tool steps only and a provider step could never reach it. Ordering
   * it after the ceiling makes the one constant mean the same thing for both.
   */
  it('fails an unsafe operation that has spent its replay attempts, rather than reporting it unknown', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          attempt: 5,
          lease_expires_at: '2026-07-17T20:05:00.000Z',
          updated_at: '2026-07-17T20:00:00.000Z',
        },
      ])
      .mockResolvedValueOnce([
        {
          ...RUNNING_ROW,
          attempt: 5,
          status: 'failed',
          error: { code: 'operation_replay_limit_exceeded', message: 'spent' },
        },
      ]);

    const claim = await claimCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'provider:1',
      operationKind: 'provider',
      inputHash: INPUT_HASH,
      retrySafety: 'unsafe',
      now: new Date('2026-07-17T20:10:00.000Z'),
    });

    expect(claim).toMatchObject({ disposition: 'failed' });
    const [sql] = vi.mocked(db.query).mock.calls[1] as [string];
    expect(sql).toMatch(/status = 'failed'/);
  });

  it('renews an active lease without touching its attempt count', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      { ...RUNNING_ROW, lease_expires_at: '2026-07-17T20:20:00.000Z' },
    ]);

    const renewed = await renewCloudAgentExecutionOperationLease(db, {
      userId: 'user-1',
      operationId: OPERATION_ID,
      leaseToken: LEASE_TOKEN,
    });

    expect(renewed).toBe(true);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringMatching(/set lease_expires_at = now\(\) \+ make_interval/i),
      [OPERATION_ID, 'user-1', LEASE_TOKEN, 240],
    );
  });

  it('reports a lost lease instead of renewing an operation another claimant already reclaimed', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([]);

    const renewed = await renewCloudAgentExecutionOperationLease(db, {
      userId: 'user-1',
      operationId: OPERATION_ID,
      leaseToken: LEASE_TOKEN,
    });

    expect(renewed).toBe(false);
  });

  it('rejects reuse of an operation key for different input', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([RUNNING_ROW]);

    await expect(
      claimCloudAgentExecutionOperation(db, {
        userId: 'user-1',
        runId: RUN_ID,
        operationKey: 'provider:1',
        operationKind: 'provider',
        inputHash: 'b'.repeat(64),
        retrySafety: 'unsafe',
      }),
    ).rejects.toBeInstanceOf(CloudAgentExecutionConflictError);
  });

  it('completes only the matching active lease and stores its replay payload', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      {
        ...RUNNING_ROW,
        status: 'completed',
        result: { answer: 42 },
        usage: { providerCalls: 1 },
        lease_token: null,
        lease_expires_at: null,
        completed_at: '2026-07-17T20:01:00.000Z',
      },
    ]);

    const operation = await completeCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      operationId: OPERATION_ID,
      leaseToken: LEASE_TOKEN,
      result: { answer: 42 },
      usage: { providerCalls: 1 },
    });

    expect(operation.status).toBe('completed');
    expect(operation.result).toEqual({ answer: 42 });
    expect(db.query).toHaveBeenCalledWith(
      expect.stringMatching(/where id = \$1[\s\S]*lease_token = \$3[\s\S]*status = 'running'/i),
      [OPERATION_ID, 'user-1', LEASE_TOKEN, { answer: 42 }, { providerCalls: 1 }],
    );
  });

  it('sums completed provider receipts for restart-safe final billing', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      {
        provider_calls: '2',
        input_tokens: '130',
        output_tokens: '34',
        cache_read_tokens: '20',
        cache_write_tokens: '7',
        cache_write_1h_tokens: '3',
        reasoning_tokens: '11',
        tool_spend_microusd: '0',
        absorbed_microusd: 0,
        provider_usage_receipts: [],
      },
    ]);

    await expect(
      getCloudAgentExecutionUsage(db, {
        userId: 'user-1',
        runId: RUN_ID,
        billingIdempotencyKey: 'agi.chat.web.request-1',
      }),
    ).resolves.toEqual({
      providerCalls: 2,
      inputTokens: 130,
      outputTokens: 34,
      cacheReadTokens: 20,
      cacheWriteTokens: 7,
      cacheWrite1hTokens: 3,
      reasoningTokens: 11,
    });
    expect(db.query).toHaveBeenCalledWith(
      expect.stringMatching(
        /jsonb_agg\(usage order by created_at, operation_key\)[\s\S]*operation_kind = 'provider'[\s\S]*status = 'completed'/i,
      ),
      [RUN_ID, 'user-1', 'agi.chat.web.request-1'],
    );
  });

  it('keeps native tool fees and the Free tool spend a durable turn recorded', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      {
        provider_calls: '2',
        input_tokens: '130',
        output_tokens: '34',
        cache_read_tokens: '0',
        cache_write_tokens: '0',
        cache_write_1h_tokens: '0',
        reasoning_tokens: '0',
        tool_spend_microusd: '5000',
        absorbed_microusd: 0,
        provider_usage_receipts: [
          {
            inputTokens: 100,
            outputTokens: 20,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
            cacheWrite1hTokens: 0,
            reasoningTokens: 0,
            webSearchRequests: 2,
            hostedCodeExecution: {
              provider: 'openai',
              requests: 1,
              containerIds: ['cntr_1'],
              elapsedMs: 30_000,
            },
          },
          {
            inputTokens: 30,
            outputTokens: 14,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
            cacheWrite1hTokens: 0,
            reasoningTokens: 0,
            webSearchRequests: 1,
            webFetchRequests: 2,
            toolSpendMicrousd: 1_500,
          },
        ],
      },
    ]);

    const usage = await getCloudAgentExecutionUsage(db, {
      userId: 'user-1',
      runId: RUN_ID,
      billingIdempotencyKey: 'agi.chat.web.request-1',
    });

    expect(usage).toMatchObject({
      providerCalls: 2,
      inputTokens: 130,
      outputTokens: 34,
      webSearchRequests: 3,
      webFetchRequests: 2,
      hostedCodeExecution: {
        provider: 'openai',
        requests: 1,
        containerIds: ['cntr_1'],
        elapsedMs: 30_000,
      },
      toolSpendMicrousd: 6_500,
    });
    expect(db.query).toHaveBeenCalledWith(
      expect.stringMatching(/operation_kind = 'tool'[\s\S]*toolSpendMicrousd/),
      [RUN_ID, 'user-1', 'agi.chat.web.request-1'],
    );
  });

  it('retains the token estimate marker when aggregating a failed provider receipt', async () => {
    const observation = {
      inputTokens: 10,
      outputTokens: 5,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 0,
      tokenSource: 'estimated' as const,
    };
    vi.mocked(db.query).mockResolvedValueOnce([
      {
        provider_calls: '1',
        input_tokens: '10',
        output_tokens: '5',
        cache_read_tokens: '0',
        cache_write_tokens: '0',
        cache_write_1h_tokens: '0',
        reasoning_tokens: '0',
        tool_spend_microusd: '0',
        absorbed_microusd: 0,
        provider_usage_receipts: [
          {
            ...observation,
            providerCallObservations: [observation],
          },
        ],
      },
    ]);
    const usage = await getCloudAgentExecutionUsage(db, {
      userId: 'user-1',
      runId: RUN_ID,
      billingIdempotencyKey: 'agi.chat.web.request-1',
    });
    expect(usage.providerCallObservations).toEqual([observation]);
    expect(usage).toMatchObject({ providerCalls: 1, inputTokens: 10, outputTokens: 5 });
  });

  it('rebuilds two subthreshold call observations from durable provider receipts', async () => {
    const observation = (costDollars: number) => ({
      inputTokens: 75,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 0,
      provider: 'fixture-provider',
      model: 'fixture-tiered-model',
      costDollars,
    });
    vi.mocked(db.query).mockResolvedValueOnce([
      {
        provider_calls: '2',
        input_tokens: '150',
        output_tokens: '0',
        cache_read_tokens: '0',
        cache_write_tokens: '0',
        cache_write_1h_tokens: '0',
        reasoning_tokens: '0',
        tool_spend_microusd: '0',
        absorbed_microusd: 0,
        provider_usage_receipts: [
          {
            providerCostDollars: 0.00375,
            providerCallObservations: [observation(0.00375)],
          },
          {
            providerCostDollars: 0.00375,
            providerCallObservations: [observation(0.00375)],
          },
        ],
      },
    ]);

    await expect(
      getCloudAgentExecutionUsage(db, {
        userId: 'user-1',
        runId: RUN_ID,
        billingIdempotencyKey: 'agi.chat.web.request-2',
      }),
    ).resolves.toMatchObject({
      providerCalls: 2,
      inputTokens: 150,
      providerCostDollars: 0.0075,
      providerCallObservations: [observation(0.00375), observation(0.00375)],
    });
  });

  it('accepts a stored observation carrying routeId, costSource, upstreamProvider, and providerReportedCostUsd', async () => {
    const observation = {
      inputTokens: 75,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 0,
      provider: 'google',
      model: 'fixture-flash-model',
      costDollars: 0.002,
      costSource: 'estimated',
      routeId: 'google/fixture-flash-model',
      upstreamProvider: 'anthropic',
      providerReportedCostUsd: 0.0019,
    };
    vi.mocked(db.query).mockResolvedValueOnce([
      {
        provider_calls: '1',
        input_tokens: '75',
        output_tokens: '0',
        cache_read_tokens: '0',
        cache_write_tokens: '0',
        cache_write_1h_tokens: '0',
        reasoning_tokens: '0',
        tool_spend_microusd: '0',
        absorbed_microusd: 0,
        provider_usage_receipts: [
          { providerCostDollars: 0.002, providerCallObservations: [observation] },
        ],
      },
    ]);

    await expect(
      getCloudAgentExecutionUsage(db, {
        userId: 'user-1',
        runId: RUN_ID,
        billingIdempotencyKey: 'agi.chat.web.request-3',
      }),
    ).resolves.toMatchObject({ providerCallObservations: [observation] });
  });

  it('synthesizes request boundaries from historical top-level usage receipts', async () => {
    const subthresholdTokens = Math.floor(TIERED_MODEL.firstTier.thresholdTokens * 0.75);
    const legacyReceipt = {
      inputTokens: subthresholdTokens,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 0,
    };
    vi.mocked(db.query).mockResolvedValueOnce([
      {
        provider_calls: '2',
        input_tokens: String(subthresholdTokens * 2),
        output_tokens: '0',
        cache_read_tokens: '0',
        cache_write_tokens: '0',
        cache_write_1h_tokens: '0',
        reasoning_tokens: '0',
        tool_spend_microusd: '0',
        absorbed_microusd: 0,
        provider_usage_receipts: [legacyReceipt, legacyReceipt],
      },
    ]);

    const usage = await getCloudAgentExecutionUsage(db, {
      userId: 'user-1',
      runId: RUN_ID,
      billingIdempotencyKey: 'agi.chat.web.request-legacy',
    });
    expect(usage.providerCallObservations?.map((call) => call.inputTokens)).toEqual([
      subthresholdTokens,
      subthresholdTokens,
    ]);

    const fallbackPricing = {
      provider: TIERED_MODEL.provider,
      model: TIERED_MODEL.id,
    };
    const separatedCost = calculateObservedProviderUsageCostDollars(usage, fallbackPricing);
    const incorrectlyAggregatedCost = LLMCostCalculator.calculateCostDollars(
      fallbackPricing.provider,
      fallbackPricing.model,
      {
        promptTokens: subthresholdTokens * 2,
        completionTokens: 0,
        totalTokens: subthresholdTokens * 2,
      },
    );
    expect(incorrectlyAggregatedCost).toBeGreaterThan(separatedCost);
  });
});

describe('unknown outcomes and partial run completion', () => {
  let db: DatabaseAdapter;

  const outcomeRow = (
    operationKey: string,
    status: string,
    error: Record<string, unknown> | null = null,
  ) => ({
    operation_key: operationKey,
    operation_kind: 'tool',
    status,
    retry_safety: 'unsafe',
    error,
  });

  beforeEach(() => {
    db = database();
  });

  it('settles an unresolved operation against the observed external result', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      { ...RUNNING_ROW, status: 'completed', result: { id: 'comment-9' }, lease_token: null },
    ]);

    const settled = await reconcileCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'tool:post-comment:1',
      observed: { outcome: 'completed', result: { id: 'comment-9' } },
    });

    expect(settled?.status).toBe('completed');
    const [sql, params] = vi.mocked(db.query).mock.calls[0]!;
    expect(sql).toContain("status = 'outcome_unknown'");
    expect(params).toEqual([
      RUN_ID,
      'user-1',
      'tool:post-comment:1',
      'completed',
      { id: 'comment-9' },
      null,
      null,
    ]);
  });

  it('reports no settlement when the operation was no longer unresolved', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([]);

    await expect(
      reconcileCloudAgentExecutionOperation(db, {
        userId: 'user-1',
        runId: RUN_ID,
        operationKey: 'tool:post-comment:1',
        observed: { outcome: 'failed', error: { message: 'never created' } },
      }),
    ).resolves.toBeNull();
  });

  it('calls a run partially completed when one step failed and another landed', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      outcomeRow('tool:a', 'completed'),
      outcomeRow('tool:b', 'failed', { message: 'The spreadsheet is read-only.' }),
    ]);

    const summary = await summarizeCloudAgentRunOutcome(db, { userId: 'user-1', runId: RUN_ID });

    expect(summary.status).toBe('completed_partial');
    expect(summary.failures).toHaveLength(1);
    expect(summary.failures[0]).toMatchObject({
      operationKey: 'tool:b',
      reason: 'The spreadsheet is read-only.',
    });
    expect(summary.unresolved).toHaveLength(0);
  });

  it('calls a run failed when nothing landed at all', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      outcomeRow('tool:a', 'failed', { message: 'The connector is disconnected.' }),
    ]);

    await expect(
      summarizeCloudAgentRunOutcome(db, { userId: 'user-1', runId: RUN_ID }),
    ).resolves.toMatchObject({ status: 'failed' });
  });

  it('keeps a run with an unresolved step out of every ending', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      outcomeRow('tool:a', 'completed'),
      outcomeRow('tool:b', 'outcome_unknown'),
    ]);

    const summary = await summarizeCloudAgentRunOutcome(db, { userId: 'user-1', runId: RUN_ID });

    expect(summary.status).toBe('outcome_unknown');
    expect(summary.unresolved.map((outcome) => outcome.operationKey)).toEqual(['tool:b']);
    expect(summary.unresolved[0]?.reason).toContain('never confirmed');
  });

  it('gives every failed step its own reason rather than one verdict for the run', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      outcomeRow('tool:a', 'failed', { message: 'The file was not found.' }),
      outcomeRow('tool:b', 'failed', null),
      outcomeRow('tool:c', 'completed'),
    ]);

    const summary = await summarizeCloudAgentRunOutcome(db, { userId: 'user-1', runId: RUN_ID });

    expect(summary.status).toBe('completed_partial');
    expect(summary.failures.map((outcome) => outcome.reason)).toEqual([
      'The file was not found.',
      'This step failed without a recorded reason.',
    ]);
  });

  // CHAT-WORKFLOW-RAW-FAILURE-REASON-01: a refused first attempt the loop
  // rotated past made an answered turn read as partial.
  const providerRow = (
    operationKey: string,
    status: string,
    error: Record<string, unknown> | null = null,
  ) => ({ ...outcomeRow(operationKey, status, error), operation_kind: 'provider' });
  const GATEWAY_REFUSAL = {
    message:
      'OpenRouter not found (404): 404 No endpoints found for a model. Filter by Guardrails removed an endpoint (ZDR violation (account settings))',
    status: 404,
  };

  it('does not count a provider attempt a later attempt of the same step replaced', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      providerRow('provider:1', 'failed', GATEWAY_REFUSAL),
      providerRow('provider:1:1', 'completed'),
    ]);

    const summary = await summarizeCloudAgentRunOutcome(db, { userId: 'user-1', runId: RUN_ID });

    expect(summary.status).toBe('completed');
    expect(summary.failures).toEqual([]);
    expect(summary.outcomes.map((outcome) => outcome.operationKey)).toEqual(['provider:1:1']);
    expect(summary.superseded).toEqual([
      expect.objectContaining({ operationKey: 'provider:1', reason: GATEWAY_REFUSAL.message }),
    ]);
  });

  it('judges a step by its last attempt when every attempt failed', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      providerRow('provider:1', 'completed'),
      providerRow('provider:2', 'failed', GATEWAY_REFUSAL),
      providerRow('provider:2:1', 'failed', { message: 'The second route failed too.' }),
    ]);

    const summary = await summarizeCloudAgentRunOutcome(db, { userId: 'user-1', runId: RUN_ID });

    expect(summary.status).toBe('completed_partial');
    expect(summary.failures.map((outcome) => outcome.operationKey)).toEqual(['provider:2:1']);
    expect(summary.superseded.map((outcome) => outcome.operationKey)).toEqual(['provider:2']);
  });

  it('leaves tool steps and lone attempts of other steps alone', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      providerRow('provider:1', 'failed', GATEWAY_REFUSAL),
      providerRow('provider:2:1', 'completed'),
      outcomeRow('provider:1:1', 'failed', { message: 'A tool row is never a provider attempt.' }),
    ]);

    const summary = await summarizeCloudAgentRunOutcome(db, { userId: 'user-1', runId: RUN_ID });

    expect(summary.superseded).toEqual([]);
    expect(summary.failures).toHaveLength(2);
  });

  it('calls a run with nothing but successes completed', async () => {
    vi.mocked(db.query).mockResolvedValueOnce([
      outcomeRow('tool:a', 'completed'),
      outcomeRow('tool:b', 'completed'),
    ]);

    await expect(
      summarizeCloudAgentRunOutcome(db, { userId: 'user-1', runId: RUN_ID }),
    ).resolves.toMatchObject({ status: 'completed', failures: [] });
  });
});

describe('Places content in the operation store', () => {
  // WEB-PLACES-CONTENT-IN-AGENT-RUN-STORES-01: Maps Platform terms let the run
  // keep a place ID and nothing else Places returned, in the card or in the
  // text the model read.
  const placesCard = buildPlacesCard(
    {
      query: 'best coffee',
      near: 'Union Square San Francisco',
      openNowRequested: false,
      providerId: GOOGLE_PLACES_PROVIDER_ID,
      attribution: GOOGLE_MAPS_ATTRIBUTION,
      places: [
        {
          placeId: 'ChIJplace-one',
          name: 'Blue Bottle Coffee',
          address: '66 Mint St',
          rating: 4.5,
          reviewCount: 1204,
          phone: '+1 415 555 0100',
          website: 'https://bluebottle.example.com',
          mapsUrl: 'https://maps.example.com/blue-bottle',
          photos: [{ reference: 'places/one/photos/a' }],
        },
      ],
    },
    { toolCallId: 'call-places-1', now: () => new Date('2026-09-05T16:14:00.000Z') },
  );
  if (!placesCard) throw new Error('Expected a places card fixture');
  const liveResult = {
    content: '1. Blue Bottle Coffee (4.5 stars, 1204 reviews)\n   66 Mint St\n   +1 415 555 0100',
    isError: false,
    interactiveCard: placesCard,
  };
  const PLACES_TEXT = /Blue Bottle|66 Mint|555 0100|bluebottle|4\.5|places\/one\/photos/;

  function storedResult(db: DatabaseAdapter): Record<string, unknown> {
    const params = vi.mocked(db.query).mock.calls[0]![1] as unknown[];
    return params.find(
      (value): value is Record<string, unknown> =>
        typeof value === 'object' && value !== null && 'interactiveCard' in value,
    )!;
  }

  it('keeps only the place IDs of a completed Places tool result', async () => {
    const db = database();
    vi.mocked(db.query).mockResolvedValueOnce([
      {
        ...RUNNING_ROW,
        operation_kind: 'tool',
        status: 'completed',
        result: {},
        lease_token: null,
      },
    ]);

    await completeCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      operationId: OPERATION_ID,
      leaseToken: LEASE_TOKEN,
      result: liveResult,
    });

    expect(JSON.stringify(placesCard)).toMatch(/Blue Bottle|66 Mint/);
    const stored = storedResult(db);
    expect(JSON.stringify(stored)).not.toMatch(PLACES_TEXT);
    expect(JSON.stringify(stored)).toContain('ChIJplace-one');
    expect(stored['isError']).toBe(false);
    // A replay parses the stored result as a tool result, so the reduced card
    // must still be a card.
    expect(parseInteractiveCardDelta({ card: stored['interactiveCard'] })).not.toBeNull();
    expect(typeof stored['content']).toBe('string');
  });

  it('keeps only the place IDs when a Places result is settled by reconciliation', async () => {
    const db = database();
    vi.mocked(db.query).mockResolvedValueOnce([
      {
        ...RUNNING_ROW,
        operation_kind: 'tool',
        status: 'completed',
        result: {},
        lease_token: null,
      },
    ]);

    await reconcileCloudAgentExecutionOperation(db, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'tool:places:1',
      observed: { outcome: 'completed', result: liveResult },
    });

    expect(JSON.stringify(storedResult(db))).not.toMatch(PLACES_TEXT);
  });

  it.each([
    ['a newer schema version', { schemaVersion: 99 }],
    [
      'a body that fails the card schema',
      { body: { query: 'best coffee', places: 'Blue Bottle' } },
    ],
  ])('drops a Places card it cannot reduce, %s, instead of storing it whole', (_why, change) => {
    const unreadable = {
      content: liveResult.content,
      isError: false,
      interactiveCard: { ...placesCard, ...change },
    };
    expect(parseInteractiveCardDelta({ card: unreadable.interactiveCard })).toMatchObject({
      recognized: false,
    });

    const stored = cloudAgentOperationResultForStorage(unreadable);

    expect(JSON.stringify(stored)).not.toMatch(PLACES_TEXT);
    expect(stored).not.toHaveProperty('interactiveCard');
    expect(stored['content']).toBe('Place details are not saved; search again to see them.');
    expect(stored['isError']).toBe(false);
  });

  it('stores a result with no Places card as it came', () => {
    const result = { content: 'Blue Bottle Coffee is on Mint St', isError: false };
    expect(cloudAgentOperationResultForStorage(result)).toBe(result);
  });

  // `buildPlacesCard` returns null for a payload it cannot shape, and the tool then returns its
  // text with no card; the card is not the only place the content sits.
  it.each(['search_places', 'plan_itinerary'])(
    'keeps a note in place of the text a %s result returns with no card',
    (toolName) => {
      const stored = cloudAgentOperationResultForStorage(
        { content: liveResult.content, isError: false },
        toolName,
      );

      expect(JSON.stringify(stored)).not.toMatch(PLACES_TEXT);
      expect(stored).toEqual({
        content: 'Place details are not saved; search again to see them.',
        isError: false,
      });
    },
  );

  it('keeps a Places tool error as it came, because it holds no Places content', () => {
    const failure = { content: 'Places search is unavailable right now.', isError: true };
    expect(cloudAgentOperationResultForStorage(failure, 'search_places')).toBe(failure);
  });

  it('keeps the text of a tool that is not a Places tool, whatever it names', () => {
    const result = { content: 'Blue Bottle Coffee is on Mint St', isError: false };
    expect(cloudAgentOperationResultForStorage(result, 'web_search')).toBe(result);
  });

  it('applies the tool name when a completed operation is stored and when one is reconciled', async () => {
    const cardless = { content: liveResult.content, isError: false };
    const settled = { ...RUNNING_ROW, operation_kind: 'tool', status: 'completed', result: {} };
    const completeDb = database();
    vi.mocked(completeDb.query).mockResolvedValueOnce([{ ...settled, lease_token: null }]);
    await completeCloudAgentExecutionOperation(completeDb, {
      userId: 'user-1',
      operationId: OPERATION_ID,
      leaseToken: LEASE_TOKEN,
      result: cardless,
      toolName: 'search_places',
    });
    const reconcileDb = database();
    vi.mocked(reconcileDb.query).mockResolvedValueOnce([{ ...settled, lease_token: null }]);
    await reconcileCloudAgentExecutionOperation(reconcileDb, {
      userId: 'user-1',
      runId: RUN_ID,
      operationKey: 'tool:places:2',
      observed: { outcome: 'completed', result: cardless },
      toolName: 'search_places',
    });

    for (const db of [completeDb, reconcileDb]) {
      const params = vi.mocked(db.query).mock.calls[0]![1] as unknown[];
      expect(JSON.stringify(params)).not.toMatch(PLACES_TEXT);
      expect(JSON.stringify(params)).toContain('Place details are not saved');
    }
  });
});
