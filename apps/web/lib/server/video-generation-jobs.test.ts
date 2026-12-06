import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const recordSettledProviderCostMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/cogs-ledger-service', () => ({
  recordSettledProviderCost: (...args: unknown[]) => recordSettledProviderCostMock(...args),
}));

import {
  acquireVideoGenerationAdmission,
  claimVideoIncidentAlert,
  claimVideoSettlementIncidentByReservation,
  completeVideoIncidentAlert,
  completeVideoSettlementIncident,
  createVideoGenerationJob,
  countExhaustedVideoIncidentAlerts,
  listPendingVideoIncidentAlertIds,
  listPendingVideoSettlementIncidentIds,
  finalizeVideoGenerationJob,
  nudgeVideoGenerationJobFromProviderEvent,
} from './video-generation-jobs';

function input(db: never, overrides: Partial<Parameters<typeof createVideoGenerationJob>[0]> = {}) {
  return {
    db,
    id: '11111111-1111-4111-8111-111111111111',
    userId: 'user-1',
    organizationId: null,
    idempotencyKey: 'agi.media.web.video.operation-123',
    requestHash: 'a'.repeat(64),
    billingLeaseToken: 'lease-video',
    provider: 'google' as const,
    model: 'catalog-video-model',
    prompt: 'a sunset',
    durationSecs: 4,
    resolution: '720p' as const,
    aspectRatio: '16:9' as const,
    generateAudio: true,
    sourceSurface: 'web' as const,
    estimatedCostCents: 20,
    estimatedDurationSecs: 150,
    admissionToken: 'admission-token-123',
    workflowRunId: 'wrun-video-1',
    ...overrides,
  };
}

describe('durable video job persistence boundary', () => {
  it('locks the profile and rejects generation once account erasure is fenced', async () => {
    const query = vi.fn().mockResolvedValue([]);
    const db = {
      transaction: (fn: (tx: unknown) => unknown) => fn({ query }),
    } as never;

    await expect(createVideoGenerationJob(input(db))).rejects.toThrow('account erasure is pending');
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/for update/i), [
      'user-1',
      'admission-token-123',
    ]);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('holds the same profile-row lock through the job INSERT', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([
        {
          id: 'user-1',
          deletion_requested_at: null,
          deletion_scheduled_for: null,
        },
      ])
      .mockRejectedValueOnce(new Error('insert reached under transaction'));
    const transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn({ query }));
    const db = { transaction } as never;

    await expect(createVideoGenerationJob(input(db))).rejects.toThrow(
      'insert reached under transaction',
    );
    expect(transaction).toHaveBeenCalledOnce();
    expect(String(query.mock.calls[0]?.[0])).toMatch(/for update/i);
    expect(String(query.mock.calls[0]?.[0])).toMatch(
      /video_generation_erasure_fence_token is null[\s\S]*video_generation_erasure_fence_expires_at <= now\(\)/i,
    );
    expect(String(query.mock.calls[1]?.[0])).toMatch(/insert into public\.video_generation_jobs/i);
  });

  it('denies a cross-tenant chat placeholder before the durable job insert', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'user-1' }])
      .mockResolvedValueOnce([]);
    const db = {
      transaction: (fn: (tx: unknown) => unknown) => fn({ query }),
    } as never;

    await expect(
      createVideoGenerationJob(
        input(db, {
          conversationId: '22222222-2222-4222-8222-222222222222',
          assistantMessageId: '33333333-3333-4333-8333-333333333333',
        }),
      ),
    ).rejects.toThrow(/missing or belongs to another account/i);

    expect(String(query.mock.calls[1]?.[0])).toMatch(/conversation\.user_id = \$2/i);
    expect(query.mock.calls[1]?.[1]).toEqual([
      '22222222-2222-4222-8222-222222222222',
      'user-1',
      '33333333-3333-4333-8333-333333333333',
      null,
    ]);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('binds the chat placeholder, the transcript patch and the temporary-chat flag to the admitted workspace', async () => {
    const WORKSPACE = '44444444-4444-4444-8444-444444444444';
    const jobRow = {
      id: '11111111-1111-4111-8111-111111111111',
      user_id: 'user-1',
      organization_id: WORKSPACE,
      provider: 'google',
      model: 'catalog-video-model',
      status: 'submitting',
      next_attempt_at: '2026-09-17T00:00:00.000Z',
      created_at: '2026-09-17T00:00:00.000Z',
      updated_at: '2026-09-17T00:00:00.000Z',
    };
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'user-1' }])
      .mockResolvedValueOnce([{ id: '33333333-3333-4333-8333-333333333333' }])
      .mockResolvedValueOnce([jobRow])
      .mockRejectedValueOnce(new Error('transcript patch reached'));
    const db = {
      transaction: (fn: (tx: unknown) => unknown) => fn({ query }),
    } as never;

    await expect(
      createVideoGenerationJob(
        input(db, {
          organizationId: WORKSPACE,
          conversationId: '22222222-2222-4222-8222-222222222222',
          assistantMessageId: '33333333-3333-4333-8333-333333333333',
        }),
      ),
    ).rejects.toThrow('transcript patch reached');

    const [placeholderSql, placeholderParams] = query.mock.calls[1] as [string, unknown[]];
    expect(placeholderSql).toMatch(/conversation\.organization_id is not distinct from \$4::uuid/i);
    expect(placeholderParams[3]).toBe(WORKSPACE);

    const [insertSql] = query.mock.calls[2] as [string, unknown[]];
    expect(insertSql.replace(/\s+/g, ' ')).toMatch(
      /select 1 from public\.web_conversations c where c\.id = \$4::uuid and c\.user_id = \$2 and c\.organization_id is not distinct from \$3::uuid/i,
    );

    const [patchSql, patchParams] = query.mock.calls[3] as [string, unknown[]];
    expect(patchSql).toMatch(/conversation\.organization_id is not distinct from \$7::uuid/i);
    expect(patchParams[6]).toBe(WORKSPACE);
  });

  it('deduplicates signed provider events while only nudging active reconciliation', async () => {
    const query = vi.fn().mockResolvedValueOnce([{ disposition: 'nudged' }]);
    const db = { query } as never;

    await expect(
      nudgeVideoGenerationJobFromProviderEvent({
        db,
        provider: 'openrouter',
        providerTaskId: 'synthetic-provider-task',
        eventKey: 'synthetic-provider-task-completed',
      }),
    ).resolves.toBe('nudged');
    const sql = String(query.mock.calls[0]?.[0]);
    expect(sql).toMatch(/last_provider_event_key is distinct from \$3/i);
    expect(sql).toMatch(/status in \('submitting', 'queued', 'processing'\)/i);
    expect(sql).not.toMatch(/finalize|media_assets|actual_cost/i);
  });

  it('claims and completes a billing incident alert under one exact lease token', async () => {
    const query = vi.fn().mockResolvedValue([]);
    const db = { query } as never;

    await claimVideoIncidentAlert({
      db,
      jobId: '11111111-1111-4111-8111-111111111111',
      claimToken: 'claim-token-123',
    });
    expect(String(query.mock.calls[0]?.[0])).toMatch(
      /incident_alert_claim_expires_at is null[\s\S]*incident_alert_claim_expires_at <= now\(\)/i,
    );

    await completeVideoIncidentAlert({
      db,
      jobId: '11111111-1111-4111-8111-111111111111',
      claimToken: 'claim-token-123',
      delivered: true,
    });
    expect(String(query.mock.calls[1]?.[0])).toMatch(
      /incident_alert_claim_token = \$2[\s\S]*incident_alert_claim_expires_at > now\(\)/i,
    );
  });

  it('treats a pre-0105 deployment as an empty incident-alert queue', async () => {
    const query = vi.fn().mockResolvedValueOnce([{ provisioned: false }]);

    await expect(listPendingVideoIncidentAlertIds({ query } as never)).resolves.toEqual([]);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('keeps exhausted alerts out of the delivery limit and orders fresh pending work first', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ provisioned: true }])
      .mockResolvedValueOnce([{ id: 'fresh-alert' }]);

    await expect(listPendingVideoIncidentAlertIds({ query } as never, 1)).resolves.toEqual([
      'fresh-alert',
    ]);
    const sql = String(query.mock.calls[1]?.[0]);
    expect(sql).toMatch(/incident_alert_status = 'pending'/i);
    expect(sql).not.toMatch(/incident_alert_status in \('pending', 'exhausted'\)/i);
    expect(sql).toMatch(/order by incident_alert_attempts, updated_at/i);
  });

  it('reports exhausted alerts through a separate operator-health count', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ provisioned: true }])
      .mockResolvedValueOnce([{ count: '21' }]);

    await expect(countExhaustedVideoIncidentAlerts({ query } as never)).resolves.toBe(21);
    expect(String(query.mock.calls[1]?.[0])).toMatch(/incident_alert_status = 'exhausted'/i);
  });

  it('atomically claims a terminal video settlement only when no durable job owns it', async () => {
    const query = vi.fn().mockResolvedValue([]);
    const db = { query } as never;

    await claimVideoSettlementIncidentByReservation({
      db,
      userId: 'user-1',
      idempotencyKey: 'agi.media.web.video.operation-123',
      claimToken: 'claim-token-123',
    });
    expect(String(query.mock.calls[0]?.[0])).toMatch(
      /metadata #>> '\{usage,operation\}' = 'video'[\s\S]*metadata #>> '\{usage,jobId\}' is null[\s\S]*for update of settlement skip locked/i,
    );

    await completeVideoSettlementIncident({
      db,
      incidentId: '22222222-2222-4222-8222-222222222222',
      claimToken: 'claim-token-123',
      delivered: true,
    });
    expect(String(query.mock.calls[1]?.[0])).toMatch(
      /video_incident_alert_claim_token = \$2[\s\S]*video_incident_alert_claim_expires_at > now\(\)/i,
    );
  });

  it('treats a pre-0105 settlement schema as an empty video-incident queue', async () => {
    const query = vi.fn().mockResolvedValueOnce([{ provisioned: false }]);

    await expect(listPendingVideoSettlementIncidentIds({ query } as never)).resolves.toEqual([]);
    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe('video settlement feeds the COGS ledger', () => {
  it('records the completed video per second of output', async () => {
    recordSettledProviderCostMock.mockClear();
    const db = {
      query: vi.fn().mockResolvedValue([
        {
          id: 'job-1',
          user_id: 'user-1',
          idempotency_key: 'k',
          request_hash: 'h',
          billing_lease_token: 't',
          provider: 'runway',
          model: 'fixture-video-model',
          prompt: 'p',
          duration_secs: 6,
          resolution: '720p',
          source_surface: 'web',
          estimated_cost_cents: 100,
          actual_cost_cents: 90,
          estimated_duration_secs: 60,
          status: 'completed',
          billing_outcome: 'completed',
          reconcile_failures: 0,
          next_attempt_at: '2026-08-01T00:00:00.000Z',
          created_at: '2026-08-01T00:00:00.000Z',
          updated_at: '2026-08-01T00:00:00.000Z',
        },
      ]),
    };

    await finalizeVideoGenerationJob({
      db: db as never,
      jobId: 'job-1',
      claimToken: 'claim',
      outcome: 'completed',
      actualCostCents: 90,
    });

    expect(recordSettledProviderCostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        provider: 'runway',
        model: 'fixture-video-model',
        actualCostCents: 90,
        sourceRef: 'video_job:job-1',
        usage: expect.objectContaining({ operation: 'video', durationSecs: 6 }),
      }),
    );
  });

  function finalizedRow(status: 'completed' | 'failed', billingOutcome: 'completed' | 'released') {
    return {
      id: 'job-2',
      user_id: 'user-1',
      idempotency_key: 'k',
      request_hash: 'h',
      billing_lease_token: 't',
      provider: 'google',
      model: 'fixture-video-model',
      prompt: 'p',
      duration_secs: 8,
      resolution: '720p',
      source_surface: 'web',
      estimated_cost_cents: 120,
      actual_cost_cents: null,
      estimated_duration_secs: 60,
      status,
      billing_outcome: billingOutcome,
      reconcile_failures: 0,
      next_attempt_at: '2026-08-01T00:00:00.000Z',
      created_at: '2026-08-01T00:00:00.000Z',
      updated_at: '2026-08-01T00:00:00.000Z',
    };
  }

  it('attributes both the delivered and the undelivered video to the chat it was made in', async () => {
    recordSettledProviderCostMock.mockClear();
    const conversation = '44444444-4444-4444-8444-444444444444';
    const withChat = (row: ReturnType<typeof finalizedRow>) => ({
      ...row,
      conversation_id: conversation,
    });
    await finalizeVideoGenerationJob({
      db: {
        query: vi.fn().mockResolvedValue([withChat(finalizedRow('completed', 'completed'))]),
      } as never,
      jobId: 'job-2',
      claimToken: 'claim',
      outcome: 'completed',
      actualCostCents: 90,
    });
    await finalizeVideoGenerationJob({
      db: {
        query: vi.fn().mockResolvedValue([withChat(finalizedRow('failed', 'released'))]),
      } as never,
      jobId: 'job-2',
      claimToken: 'claim',
      outcome: 'failed',
      publicError: 'refused',
      undeliveredProviderCostCents: 120,
    });

    expect(recordSettledProviderCostMock).toHaveBeenCalledTimes(2);
    for (const call of recordSettledProviderCostMock.mock.calls) {
      expect(call[0]).toMatchObject({ sessionId: conversation });
    }
  });

  it('records what the provider charged for an undelivered video without billing the account', async () => {
    recordSettledProviderCostMock.mockClear();
    const db = { query: vi.fn().mockResolvedValue([finalizedRow('failed', 'released')]) };

    await finalizeVideoGenerationJob({
      db: db as never,
      jobId: 'job-2',
      claimToken: 'claim',
      outcome: 'failed',
      publicError: 'refused',
      undeliveredProviderCostCents: 120,
    });

    expect(db.query.mock.calls[0]?.[1]).toEqual([
      'job-2',
      'claim',
      'failed',
      null,
      'refused',
      null,
    ]);
    expect(recordSettledProviderCostMock).toHaveBeenCalledTimes(1);
    expect(recordSettledProviderCostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'google',
        actualCostCents: 120,
        sourceRef: 'video_job:job-2',
        taskOutcome: 'undelivered',
        usage: expect.objectContaining({ operation: 'video', durationSecs: 8 }),
      }),
    );
  });

  it('records nothing for a failure the provider never charged for', async () => {
    recordSettledProviderCostMock.mockClear();
    const db = { query: vi.fn().mockResolvedValue([finalizedRow('failed', 'released')]) };

    await finalizeVideoGenerationJob({
      db: db as never,
      jobId: 'job-2',
      claimToken: 'claim',
      outcome: 'failed',
      publicError: 'provider failed',
    });

    expect(recordSettledProviderCostMock).not.toHaveBeenCalled();
  });

  it('never records an undelivered cost over a job a concurrent finalization delivered', async () => {
    recordSettledProviderCostMock.mockClear();
    const db = { query: vi.fn().mockResolvedValue([finalizedRow('completed', 'completed')]) };

    await finalizeVideoGenerationJob({
      db: db as never,
      jobId: 'job-2',
      claimToken: 'claim',
      outcome: 'failed',
      publicError: 'refused',
      undeliveredProviderCostCents: 120,
    });

    expect(recordSettledProviderCostMock).toHaveBeenCalledTimes(1);
    expect(recordSettledProviderCostMock).toHaveBeenCalledWith(
      expect.objectContaining({ sourceRef: 'video_job:job-2' }),
    );
    expect(recordSettledProviderCostMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ taskOutcome: 'undelivered' }),
    );
  });
});

describe('acquireVideoGenerationAdmission SQL', () => {
  it('casts every make_interval bound so Postgres can resolve the function', async () => {
    let sql = '';
    let params: unknown[] = [];
    const db = {
      query: async (text: string, values: unknown[]) => {
        sql = text;
        params = values;
        return [{ id: 'user-1' }];
      },
    } as unknown as never;

    await acquireVideoGenerationAdmission({
      db,
      userId: 'user-1',
      admissionToken: 'admission-token-123',
    });

    const interval = /make_interval\(([\s\S]*?)\)\s*\n/.exec(sql)?.[1] ?? '';
    expect(interval).toContain('secs =>');
    const placeholders = interval.match(/\$\d+(::\w+)?/g) ?? [];
    expect(placeholders.length).toBeGreaterThan(0);
    for (const placeholder of placeholders) {
      expect(placeholder).toMatch(/::(int|integer|numeric)$/);
    }
    expect(params.length).toBeGreaterThanOrEqual(5);
  });
});
