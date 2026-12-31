import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const {
  FREE_USAGE_REFUSAL_REASONS,
  OUTSIDE_COHORT_DEFAULT_MODE,
  freeUsageRefusalError,
  freeUsageRefusalMessage,
  freeUsageRefusalResetAt,
  parseAdmissionRow,
  previewFreeUsageStop,
} = await import('../free-usage-program');
const { createManagedUsageErrorBody } =
  await import('@/lib/services/managed-usage-request-service');

const ADMIT = {
  decision: 'admit',
  reason: null,
  funding_class: 'early_access',
  ceiling_microusd: '6000000',
  five_hour_microusd: null,
  weekly_microusd: null,
  monthly_microusd: null,
  reset_at: '2026-11-30T00:00:00.000Z',
  disabled_features: ['search', 'not-a-feature'],
};

describe('Free usage program configuration', () => {
  it('gives accounts outside the cohort the Free plan, as the owner decided', () => {
    expect(OUTSIDE_COHORT_DEFAULT_MODE).toBe('provisional_free');
  });

  it('reads an admission row into the plan windows and the switched-off features', () => {
    expect(parseAdmissionRow(ADMIT)).toEqual({
      admitted: true,
      fundingClass: 'early_access',
      ceilingMicrousd: 6_000_000,
      windows: null,
      exitReason: null,
      resetAt: '2026-11-30T00:00:00.000Z',
      disabledFeatures: ['search'],
      networkDailyMicrousd: null,
    });
  });

  it('carries provisional windows and the reason an account left the cohort', () => {
    const parsed = parseAdmissionRow({
      ...ADMIT,
      funding_class: 'public_free',
      reason: 'budget_exhausted',
      five_hour_microusd: 25_000,
      weekly_microusd: 125_000,
      monthly_microusd: '250000',
    });
    expect(parsed).toMatchObject({
      admitted: true,
      fundingClass: 'public_free',
      exitReason: 'budget_exhausted',
      windows: {
        fiveHourBudgetMicrousd: 25_000,
        weeklyBudgetMicrousd: 125_000,
        monthlyBudgetMicrousd: 250_000,
      },
    });
  });

  it('refuses when the row is missing, unknown or names no known class', () => {
    expect(parseAdmissionRow(undefined)).toEqual({
      admitted: false,
      reason: 'controls_unavailable',
      resetAt: null,
    });
    expect(
      parseAdmissionRow({ ...ADMIT, decision: 'refuse', reason: 'something_new' }),
    ).toMatchObject({ admitted: false, reason: 'controls_unavailable' });
    expect(parseAdmissionRow({ ...ADMIT, funding_class: 'paid_subscription' })).toMatchObject({
      admitted: false,
    });
  });

  it('gives every refusal one line with an upgrade path and no meter', () => {
    for (const reason of FREE_USAGE_REFUSAL_REASONS) {
      const message = freeUsageRefusalMessage(reason, '2026-12-01T00:00:00.000Z', 'voice');
      expect(message).not.toMatch(/\n/);
      expect(message).toMatch(/upgrade/i);
      expect(message).not.toMatch(/\d+\s*%|\$\d/);
    }
  });

  it('names the date a budget pause ends and the date the cohort ended', () => {
    expect(freeUsageRefusalMessage('budget_exhausted', '2026-11-30T00:00:00.000Z')).toBe(
      'Early access testing has used its shared budget and is paused until Nov 30, 2026, 00:00 UTC. Upgrade to keep going.',
    );
    expect(freeUsageRefusalMessage('public_budget_exhausted', '2026-12-03T00:00:00.000Z')).toBe(
      "Free cloud usage has reached today's shared limit and is paused until Dec 3, 2026, 00:00 UTC. Upgrade to keep going.",
    );
    expect(freeUsageRefusalMessage('network_limit', '2027-01-11T00:00:00.000Z')).toBe(
      "Free cloud usage from your network has reached today's limit and is paused until Jan 11, 2027, 00:00 UTC. Everyone on the same internet connection shares it. Upgrade to keep going.",
    );
    expect(freeUsageRefusalMessage('cohort_ended', '2027-01-01T00:00:00.000Z')).toBe(
      'Early access ended on Jan 1, 2027. Upgrade to keep using cloud models.',
    );
    expect(freeUsageRefusalMessage('feature_paused', null, 'voice')).toBe(
      'Voice is paused on the Free plan for now. Upgrade to keep using it.',
    );
  });

  it('sends the reason and its reset beside the Free limit code clients already read', () => {
    const at = '2026-12-03T00:00:00.000Z';
    for (const reason of FREE_USAGE_REFUSAL_REASONS.filter((each) => each !== 'capacity_busy')) {
      const error = freeUsageRefusalError(reason, at, 'voice');
      expect(error.status).toBe(429);
      expect(createManagedUsageErrorBody(error, 'insufficient_quota').error).toMatchObject({
        code: 'free_trial_token_budget_reached',
        message: freeUsageRefusalMessage(reason, at, 'voice'),
        free_reason: reason,
      });
    }
    const shared = createManagedUsageErrorBody(
      freeUsageRefusalError('public_budget_exhausted', at),
      'insufficient_quota',
    );
    expect(shared.error).toMatchObject({ resets_at: at });
    const ended = createManagedUsageErrorBody(
      freeUsageRefusalError('cohort_ended', at),
      'insufficient_quota',
    );
    expect(ended.error).not.toHaveProperty('resets_at');
  });

  it('answers a busy line as a wait of seconds: the free-capacity code, a retry time and no reset', () => {
    vi.useFakeTimers({ now: new Date('2026-12-20T10:00:00.000Z') });
    try {
      const body = createManagedUsageErrorBody(
        freeUsageRefusalError('capacity_busy', null),
        'insufficient_quota',
      ).error;
      expect(body).toMatchObject({
        code: 'free_capacity_unavailable',
        type: 'rate_limit_error',
        free_reason: 'capacity_busy',
        retry_at: '2026-12-20T10:00:10.000Z',
      });
      expect(body.message).toMatch(
        /^Free models are full right now\. Try again shortly, or use your own provider key\./,
      );
      expect(body).not.toHaveProperty('resets_at');
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers a reset countdown only for refusals that end by themselves', () => {
    const at = '2026-11-30T00:00:00.000Z';
    expect(freeUsageRefusalResetAt('budget_exhausted', at)).toBe(at);
    expect(freeUsageRefusalResetAt('public_budget_exhausted', at)).toBe(at);
    expect(freeUsageRefusalResetAt('cohort_ended', at)).toBeNull();
    expect(freeUsageRefusalResetAt('waitlist', at)).toBeNull();
  });
});

describe('previewFreeUsageStop', () => {
  const input = {
    userId: 'user-free',
    providers: ['openai', 'anthropic'],
    feature: 'chat' as const,
  };
  const refusal = (reason: string, resetAt: Date | string | null = null) => ({
    decision: 'refuse',
    reason,
    reset_at: resetAt,
  });
  const admit = { decision: 'admit', reason: null, reset_at: null };
  const dbAnswering = (rows: unknown[] | Error, roomAfterHolds = 0) => {
    const query = vi.fn(async (sql: string) => {
      if (rows instanceof Error) throw rows;
      if (sql.includes('free_usage_room_after_holds')) return [{ room: String(roomAfterHolds) }];
      return rows;
    });
    return { db: { query } as never, query };
  };

  it("asks about every provider in one statement and names the first provider's stop", async () => {
    const { db, query } = dbAnswering([
      refusal('public_budget_exhausted', new Date('2026-12-14T00:00:00Z')),
      refusal('provider_paused'),
    ]);

    await expect(previewFreeUsageStop(db, input)).resolves.toEqual({
      reason: 'public_budget_exhausted',
      resetAt: '2026-12-14T00:00:00.000Z',
    });
    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('public.free_usage_admission_preview($1, asked.provider, $3, $4)');
    expect(sql).toContain('order by asked.position');
    expect(params).toEqual(['user-free', ['openai', 'anthropic'], 'chat', 'provisional_free']);
  });

  it('answers nothing while turns in flight fill the line: it lifts in seconds', async () => {
    const { db } = dbAnswering(
      [refusal('public_budget_exhausted'), refusal('public_budget_exhausted')],
      105_000,
    );

    await expect(previewFreeUsageStop(db, input)).resolves.toBeNull();
  });

  it('names no reset for a stop that does not lift by itself', async () => {
    const { db } = dbAnswering([refusal('feature_paused'), refusal('feature_paused')]);

    await expect(previewFreeUsageStop(db, input)).resolves.toEqual({
      reason: 'feature_paused',
      resetAt: null,
    });
  });

  it('answers nothing while one provider would still admit the turn', async () => {
    const { db } = dbAnswering([refusal('provider_paused'), admit]);

    await expect(previewFreeUsageStop(db, input)).resolves.toBeNull();
  });

  it('answers nothing when a provider has no row', async () => {
    const { db } = dbAnswering([refusal('provider_paused')]);

    await expect(previewFreeUsageStop(db, input)).resolves.toBeNull();
  });

  it('asks nothing when there is no provider to ask about', async () => {
    const { db, query } = dbAnswering([]);

    await expect(previewFreeUsageStop(db, { ...input, providers: [] })).resolves.toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it('answers nothing when the preview cannot be read; admission still decides the turn', async () => {
    const { db } = dbAnswering(new Error('no such function'));

    await expect(previewFreeUsageStop(db, input)).resolves.toBeNull();
  });
});
