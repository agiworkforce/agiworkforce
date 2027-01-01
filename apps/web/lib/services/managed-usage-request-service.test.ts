import { createHash } from 'node:crypto';
import { createMemoryKeyValueStore } from '@agiworkforce/key-value';
import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { BILLING_PERIOD_NOT_RENEWED_CODE, MICROUSD_PER_CREDIT } from '@agiworkforce/types';
import { BLOCK_APPEAL_PATH } from '@/lib/security-audit';

vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  resolvePromotionalCaps: vi.fn(async ({ caps }: { caps: unknown }) => caps),
}));

const counters = vi.hoisted(() => ({ store: null as unknown }));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => counters.store,
}));

const recordSettledProviderCost = vi.hoisted(() => vi.fn());
const loggerError = vi.hoisted(() => vi.fn());
vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    error: (...args: unknown[]) => loggerError(...args),
  },
}));
vi.mock('@/lib/services/cogs-ledger-service', () => ({
  recordSettledProviderCost: (...args: unknown[]) => recordSettledProviderCost(...args),
  supersedeRecoveryCostEstimates: vi.fn(async () => undefined),
  getOrganizationMonthToDateSpendCents: vi.fn(async () => 0),
}));

const settleCreditsDurably = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]) => ({
    status: 'succeeded',
    success: true,
    attempt_count: 1,
  })),
);
vi.mock('@/lib/services/credit-service', () => ({
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),

  CreditService: {
    settleCreditsDurably: (...args: unknown[]) => settleCreditsDurably(...args),
    generateIdempotencyKey: (userId: string, operationType: string, requestId: string) =>
      `${userId}:${operationType}:${requestId}`,
  },
}));

import {
  MANAGED_CHAT_CONTRACT_VERSION,
  ManagedUsageRequestError,
  TOP_UP_HREF,
  UPGRADE_HREF,
  USAGE_HREF,
  createManagedUsageErrorBody,
  finalizeManagedUsageRequest,
  recordAbsorbedManagedUsage,
  fingerprintManagedUsageRequest,
  managedUsageFailure,
  markManagedUsageProviderStarted,
  parseManagedUsageIdempotencyKey,
  reserveManagedUsageProviderStep,
  reserveManagedUsageRequest,
  managedUsageRefusalFor,
  modelExceedsRemainingUsageRefusal,
  periodUsageExhaustedRefusal,
  planUsageRecovery,
  planUsageRefusalSubject,
  resolveManagedQuotaRecovery,
  usageCreditsEnabled,
} from './managed-usage-request-service';

function fakeDb(rows: Record<string, unknown>[]): DatabaseAdapter {
  return {
    query: vi.fn().mockResolvedValue(rows),
    execute: vi.fn(),
    transaction: vi.fn(),
    withUser: vi.fn(),
    dispose: vi.fn(),
  } as unknown as DatabaseAdapter;
}

const PREMIUM_FIVE_HOUR_MICROUSD = 250 * MICROUSD_PER_CREDIT;
const PREMIUM_WEEKLY_MICROUSD = 500 * MICROUSD_PER_CREDIT;
const PREMIUM_FLAGSHIP_WEEKLY_MICROUSD = 250 * MICROUSD_PER_CREDIT;

describe('managed usage request service', () => {
  it('serializes one shared public error envelope while callers choose the error type', () => {
    const error = new ManagedUsageRequestError(
      'Wait for usage to leave the window.',
      429,
      'rolling_weekly_limit_reached',
    );

    expect(createManagedUsageErrorBody(error, 'insufficient_quota')).toEqual({
      error: {
        message: 'Wait for usage to leave the window.',
        type: 'insufficient_quota',
        code: 'rolling_weekly_limit_reached',
        contract_version: MANAGED_CHAT_CONTRACT_VERSION,
      },
    });
  });

  it('publishes a versioned error contract for missing legacy keys', () => {
    expect(MANAGED_CHAT_CONTRACT_VERSION).toBe('2026-07-15');
    expect(() => parseManagedUsageIdempotencyKey(null)).toThrowError(
      expect.objectContaining({
        code: 'idempotency_key_required',
        status: 400,
        contractVersion: '2026-07-15',
      }),
    );
  });

  it('rejects malformed keys and accepts retry-safe external caller keys', () => {
    expect(() => parseManagedUsageIdempotencyKey('bad key')).toThrowError(
      expect.objectContaining({ code: 'invalid_idempotency_key', status: 400 }),
    );
    expect(parseManagedUsageIdempotencyKey('external-client:turn_123')).toBe(
      'external-client:turn_123',
    );
  });

  it('fingerprints canonical JSON independently of object key order', () => {
    const left = fingerprintManagedUsageRequest({ stream: true, model: 'm', messages: [] });
    const right = fingerprintManagedUsageRequest({ messages: [], model: 'm', stream: true });
    expect(left).toBe(right);
    expect(left).toBe(
      createHash('sha256')
        .update(JSON.stringify({ messages: [], model: 'm', stream: true }))
        .digest('hex'),
    );
  });

  it('reserves through the RLS-bound lifecycle and retains its lease identity', async () => {
    const db = fakeDb([
      {
        reservation_decision: 'acquired',
        request_status: 'reserved',
        lease_token: 'lease-1',
        estimated_cost_microusd: 70000,
        settlement_status: 'succeeded',
        error_code: null,
      },
    ]);

    const reservation = await reserveManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.send.turn_12345',
      requestHash: 'a'.repeat(64),
      provider: 'anthropic',
      model: 'fixture-model',
      estimatedCostCents: 7,
      leaseToken: 'lease-1',
      planTier: 'premium',
      isFlagship: true,
    });

    expect(reservation).toMatchObject({
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.send.turn_12345',
      requestHash: 'a'.repeat(64),
      leaseToken: 'lease-1',
      estimatedCostCents: 7,
      routeId: 'anthropic/fixture-model',
    });
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('reserve_managed_usage_request_with_limits_microusd'),
      [
        'user_1',
        'agi.chat.web.send.turn_12345',
        'a'.repeat(64),
        'anthropic',
        'fixture-model',
        70_000,
        'lease-1',
        900,
        PREMIUM_FIVE_HOUR_MICROUSD,
        PREMIUM_WEEKLY_MICROUSD,
        PREMIUM_FLAGSHIP_WEEKLY_MICROUSD,
        true,
      ],
    );
  });

  it('reserves Ultra without a session ceiling while retaining its weekly ceiling', async () => {
    const db = fakeDb([
      {
        reservation_decision: 'acquired',
        request_status: 'reserved',
        lease_token: 'ultra-lease',
        estimated_cost_microusd: 70_000,
      },
    ]);
    await reserveManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.send.ultra_request',
      requestHash: 'f'.repeat(64),
      provider: 'anthropic',
      model: 'fixture-model',
      estimatedCostCents: 7,
      leaseToken: 'ultra-lease',
      planTier: 'ultra',
      isFlagship: false,
    });
    const call = vi
      .mocked(db.query)
      .mock.calls.find(([sql]) =>
        sql.includes('reserve_managed_usage_request_with_limits_microusd'),
      );
    expect(call).toBeDefined();
    expect(call?.[1]?.[8]).toBeNull();
    expect(call?.[1]?.[9]).toBe(5_000 * MICROUSD_PER_CREDIT);
  });

  it.each([
    ['in_progress', 409, 'idempotency_in_progress'],
    ['completed', 409, 'idempotency_replay'],
    ['conflict', 409, 'idempotency_conflict'],
    ['declined', 402, 'insufficient_credits'],
  ] as const)('maps %s reservations to an explicit API error', async (decision, status, code) => {
    const db = fakeDb([
      {
        reservation_decision: decision,
        request_status: decision,
        lease_token: null,
        estimated_cost_microusd: 70000,
      },
    ]);

    const error = await reserveManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'external-client:turn_123',
      requestHash: 'b'.repeat(64),
      provider: 'openai',
      model: 'fixture-model',
      estimatedCostCents: 7,
      leaseToken: 'lease-2',
      planTier: 'premium',
      isFlagship: false,
    }).catch((caught) => caught);

    expect(error).toBeInstanceOf(ManagedUsageRequestError);
    expect(error).toMatchObject({ status, code });
  });

  it('words a declined reservation without a purchase, which only a caller that knows the payer may add', async () => {
    const db = fakeDb([
      {
        reservation_decision: 'declined',
        request_status: 'declined',
        lease_token: null,
        estimated_cost_microusd: 70000,
      },
    ]);

    const error = await reserveManagedUsageRequest({
      db,
      userId: 'seat_member_1',
      idempotencyKey: 'external-client:turn_seat',
      requestHash: 'c'.repeat(64),
      provider: 'openai',
      model: 'fixture-model',
      estimatedCostCents: 7,
      leaseToken: 'lease-3',
      planTier: 'team',
      isFlagship: false,
    }).catch((caught) => caught);

    expect(error).toMatchObject({ status: 402, code: 'insufficient_credits' });
    expect(error.message).toBe('Plan usage is used up. Wait for the reset.');
  });

  it.each([
    [
      'session_limit',
      'rolling_five_hour_limit_reached',
      '5-hour limit reached. Wait for the reset.',
    ],
    ['weekly_limit', 'rolling_weekly_limit_reached', 'Weekly limit reached. Wait for the reset.'],
    ['flagship_weekly_limit', 'flagship_weekly_limit_reached', null],
  ] as const)('maps %s to a fail-closed rolling-cap error', async (decision, code, message) => {
    const db = fakeDb([
      {
        reservation_decision: decision,
        request_status: 'declined',
        lease_token: null,
        estimated_cost_microusd: 70000,
      },
    ]);

    const error = await reserveManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'external-client:turn_123',
      requestHash: 'd'.repeat(64),
      provider: 'openai',
      model: 'fixture-model',
      estimatedCostCents: 7,
      leaseToken: 'lease-4',
      planTier: 'premium',
      isFlagship: decision === 'flagship_weekly_limit',
    }).catch((caught) => caught);

    expect(error).toBeInstanceOf(ManagedUsageRequestError);
    expect(error).toMatchObject({ status: 429, code });
    // The ledger knows nothing of who pays for the plan, so it offers no purchase.
    if (message) expect(error.message).toBe(message);
  });

  it('reports a reservation that usage credits paid for once the plan window was full', async () => {
    const db = {
      query: vi.fn(async (sql: string) =>
        sql.includes('select is_overage')
          ? [{ is_overage: true }]
          : [
              {
                reservation_decision: 'acquired',
                request_status: 'reserved',
                lease_token: 'lease-credits',
                estimated_cost_microusd: 70000,
                settlement_status: 'succeeded',
                error_code: null,
              },
            ],
      ),
      execute: vi.fn(),
    } as unknown as DatabaseAdapter;

    const reservation = await reserveManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.send.turn_credits',
      requestHash: 'c'.repeat(64),
      provider: 'anthropic',
      model: 'fixture-model',
      estimatedCostCents: 7,
      leaseToken: 'lease-credits',
      planTier: 'ultra',
      isFlagship: false,
    });

    expect(reservation.fundedByUsageCredits).toBe(true);
  });

  const STRIPE_BILLED = {
    plan_tier: 'ultra',
    status: 'active',
    stripe_customer_id: 'cus_fixture',
    stripe_subscription_id: 'sub_fixture',
  };
  const MANUALLY_BILLED = { plan_tier: 'ultra', status: 'active' };

  it.each([
    ['stripe', true, 0, '5-hour limit reached. Add usage credits or wait for the reset.'],
    ['stripe', false, 5_000_000, '5-hour limit reached. Turn on credits or wait for the reset.'],
    [
      'manual',
      true,
      0,
      '5-hour limit reached. Wait for the reset or ask whoever manages your plan.',
    ],
    [
      'manual',
      false,
      5_000_000,
      '5-hour limit reached. Wait for the reset or ask whoever manages your plan.',
    ],
  ] as const)(
    'states what a %s-billed account can do with usage credits at a full 5-hour window (on: %s)',
    async (billing, overageEnabled, availableMicrousd, message) => {
      const db = {
        query: vi.fn(async (sql: string) =>
          sql.includes('usage_credits_enabled as overage_enabled')
            ? [
                {
                  ...(billing === 'stripe' ? STRIPE_BILLED : MANUALLY_BILLED),
                  overage_enabled: overageEnabled,
                  available_microusd: availableMicrousd,
                },
              ]
            : [
                {
                  reservation_decision: 'session_limit',
                  request_status: 'declined',
                  lease_token: null,
                  estimated_cost_microusd: 70000,
                },
              ],
        ),
        execute: vi.fn(),
      } as unknown as DatabaseAdapter;

      const error = await reserveManagedUsageRequest({
        db,
        userId: 'user_1',
        idempotencyKey: 'external-client:turn_window',
        requestHash: 'e'.repeat(64),
        provider: 'anthropic',
        model: 'fixture-model',
        estimatedCostCents: 7,
        leaseToken: 'lease-window',
        planTier: 'max',
        isFlagship: false,
      }).catch((caught) => caught);

      expect(error).toMatchObject({
        status: 429,
        code: 'rolling_five_hour_limit_reached',
        message,
      });
    },
  );

  // Owner rule of 2026-12-01: past the proprietary share an explicit pick runs
  // on usage credits that are on and cover it; otherwise one line says when the
  // share resets and that open models still work.
  it.each([
    [
      'stripe',
      true,
      0,
      "You've used this week's share for proprietary models and your usage credits don't cover this message; it resets in 6 days. Open models still work, or buy more credits.",
    ],
    [
      'stripe',
      false,
      5_000_000,
      "You've used this week's share for proprietary models; it resets in 6 days. Open models still work, or turn on usage credits in Settings > Billing.",
    ],
    [
      'stripe',
      false,
      0,
      "You've used this week's share for proprietary models; it resets in 6 days. Open models still work.",
    ],
    [
      'manual',
      true,
      0,
      "You've used this week's share for proprietary models and your usage credits don't cover this message; it resets in 6 days. Open models still work, or ask whoever manages your plan to add credits.",
    ],
    [
      'manual',
      false,
      5_000_000,
      "You've used this week's share for proprietary models; it resets in 6 days. Open models still work, or ask whoever manages your plan to turn on your usage credits.",
    ],
  ] as const)(
    'refuses a %s-billed pick past the proprietary share in one line (credits on: %s)',
    async (billing, overageEnabled, availableMicrousd, message) => {
      const halfUsedAt = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const db = {
        query: vi.fn(async (sql: string) =>
          sql.includes('usage_credits_enabled as overage_enabled')
            ? [
                {
                  ...(billing === 'stripe' ? STRIPE_BILLED : MANUALLY_BILLED),
                  overage_enabled: overageEnabled,
                  available_microusd: availableMicrousd,
                },
              ]
            : sql.includes('as half_used_at')
              ? [{ used_microusd: 1, half_used_at: halfUsedAt }]
              : [
                  {
                    reservation_decision: 'flagship_weekly_limit',
                    request_status: 'declined',
                    lease_token: null,
                    estimated_cost_microusd: 70000,
                  },
                ],
        ),
        execute: vi.fn(),
      } as unknown as DatabaseAdapter;

      const error = await reserveManagedUsageRequest({
        db,
        userId: 'user_1',
        idempotencyKey: 'external-client:turn_share',
        requestHash: 'f'.repeat(64),
        provider: 'anthropic',
        model: 'fixture-model',
        estimatedCostCents: 7,
        leaseToken: 'lease-share',
        planTier: 'max',
        isFlagship: true,
      }).catch((caught) => caught);

      expect(error).toMatchObject({ status: 429, code: 'flagship_weekly_limit_reached', message });
      expect(String(error.message)).not.toContain('\n');
    },
  );

  it.each([
    [
      'stripe',
      'Plan usage is used up. Turn on credits or wait for the reset.',
      'Plan usage is used up. Turn on credits to keep going.',
    ],
    [
      'manual',
      'Plan usage is used up. Wait for the reset or ask whoever manages your plan.',
      'Plan usage is used up. Ask whoever manages your plan.',
    ],
  ] as const)(
    'refuses a %s-billed account past its monthly plan allowance without spending switched-off credits',
    async (billing, message, besideReset) => {
      const db = {
        query: vi.fn(async (sql: string) =>
          sql.includes('usage_credits_enabled as overage_enabled')
            ? [
                {
                  ...(billing === 'stripe' ? STRIPE_BILLED : MANUALLY_BILLED),
                  overage_enabled: false,
                  available_microusd: 5_000_000,
                },
              ]
            : [
                {
                  reservation_decision: 'declined',
                  request_status: 'declined',
                  lease_token: null,
                  estimated_cost_microusd: 120_000,
                  error_code: 'INSUFFICIENT_CREDITS',
                },
              ],
        ),
        execute: vi.fn(),
      } as unknown as DatabaseAdapter;

      const error = await reserveManagedUsageRequest({
        db,
        userId: 'user_1',
        idempotencyKey: 'external-client:turn_month',
        requestHash: '9'.repeat(64),
        provider: 'anthropic',
        model: 'fixture-model',
        estimatedCostCents: 12,
        leaseToken: 'lease-month',
        planTier: 'max',
        isFlagship: false,
      }).catch((caught) => caught);

      expect(error).toMatchObject({ status: 402, code: 'insufficient_credits', message });
      // The owner words the same refusal for a surface that shows the reset
      // time beside it, from what the ledger knew about the credits.
      const subject = planUsageRefusalSubject({
        subscription: {
          plan_tier: 'max',
          stripe_subscription_id: billing === 'stripe' ? 'sub_fixture' : null,
        },
        upgradesOpen: false,
      });
      expect(managedUsageRefusalFor(error, subject, { resetShown: true }).error.message).toBe(
        besideReset,
      );
    },
  );

  it.each([
    [
      'stripe',
      'Fast mode is billed to usage credits, and they do not cover this message. Turn on usage credits or add more in Settings > Billing, or turn fast mode off.',
    ],
    [
      'manual',
      'Fast mode is billed to usage credits, and they do not cover this message. Turn fast mode off, or ask whoever manages your plan to add usage credits.',
    ],
  ] as const)(
    'points a %s-billed account refused fast mode at what it can change',
    async (billing, message) => {
      const db = {
        query: vi.fn(async (sql: string) =>
          sql.includes('usage_credits_enabled as overage_enabled')
            ? [
                {
                  ...(billing === 'stripe' ? STRIPE_BILLED : MANUALLY_BILLED),
                  overage_enabled: false,
                  available_microusd: 0,
                },
              ]
            : [
                {
                  reservation_decision: 'extra_usage_required',
                  request_status: 'declined',
                  lease_token: null,
                  estimated_cost_microusd: 70000,
                },
              ],
        ),
        execute: vi.fn(),
      } as unknown as DatabaseAdapter;

      const error = await reserveManagedUsageRequest({
        db,
        userId: 'user_1',
        idempotencyKey: 'external-client:turn_fast',
        requestHash: 'f'.repeat(64),
        provider: 'anthropic',
        model: 'fixture-model',
        estimatedCostCents: 7,
        leaseToken: 'lease-fast',
        planTier: 'ultra',
        isFlagship: false,
      }).catch((caught) => caught);

      expect(error).toMatchObject({
        status: 402,
        code: 'extra_usage_required',
        message,
      });
    },
  );

  it('logs the database failure it hides behind the billing-unavailable envelope', async () => {
    const failure = Object.assign(
      new Error('permission denied for function reserve_managed_usage'),
      {
        code: '42501',
      },
    );
    const db = fakeDb([]);
    vi.mocked(db.query).mockImplementation(async (sql) => {
      if (sql.includes('reserve_managed_usage_request_with_limits_microusd')) throw failure;
      return [];
    });

    await expect(
      reserveManagedUsageRequest({
        db,
        userId: 'user_1',
        idempotencyKey: 'agi.chat.web.send.turn_12345',
        requestHash: 'a'.repeat(64),
        provider: 'anthropic',
        model: 'fixture-model',
        estimatedCostCents: 7,
        planTier: 'premium',
        isFlagship: true,
      }),
    ).rejects.toMatchObject({ status: 503, code: 'billing_unavailable' });

    expect(loggerError).toHaveBeenCalledWith(
      expect.objectContaining({ error: failure, code: '42501', statement: expect.any(String) }),
      expect.stringContaining('usage query failed'),
    );
  });

  const reserveInput = (db: DatabaseAdapter) => ({
    db,
    userId: 'user_1',
    idempotencyKey: 'agi.chat.web.send.turn_12345',
    requestHash: 'a'.repeat(64),
    provider: 'anthropic',
    model: 'fixture-model',
    estimatedCostCents: 7,
    leaseToken: 'lease-1',
    planTier: 'premium',
    isFlagship: true,
  });
  const acquired = {
    reservation_decision: 'acquired',
    request_status: 'reserved',
    lease_token: 'lease-1',
    estimated_cost_microusd: 70000,
    settlement_status: 'succeeded',
    error_code: null,
  };
  const reserveCalls = (db: DatabaseAdapter) =>
    vi
      .mocked(db.query)
      .mock.calls.filter(([sql]) =>
        String(sql).includes('reserve_managed_usage_request_with_limits_microusd'),
      );

  it('runs a reservation that lost a deadlock once more, since the database rolled it back', async () => {
    const deadlock = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    const db = fakeDb([]);
    let attempts = 0;
    vi.mocked(db.query).mockImplementation(async (sql) => {
      if (!sql.includes('reserve_managed_usage_request_with_limits_microusd')) return [];
      attempts += 1;
      if (attempts === 1) throw deadlock;
      return [acquired];
    });

    await expect(reserveManagedUsageRequest(reserveInput(db))).resolves.toMatchObject({
      leaseToken: 'lease-1',
    });
    expect(reserveCalls(db)).toHaveLength(2);
  });

  it('refuses after one retry when the reservation keeps losing serialization conflicts', async () => {
    const conflict = Object.assign(new Error('could not serialize access'), { code: '40001' });
    const db = fakeDb([]);
    vi.mocked(db.query).mockImplementation(async (sql) => {
      if (sql.includes('reserve_managed_usage_request_with_limits_microusd')) throw conflict;
      return [];
    });

    await expect(reserveManagedUsageRequest(reserveInput(db))).rejects.toMatchObject({
      status: 503,
      code: 'billing_unavailable',
    });
    expect(reserveCalls(db)).toHaveLength(2);
    expect(loggerError).toHaveBeenCalledWith(
      expect.objectContaining({ code: '40001', attempt: 2 }),
      expect.stringContaining('usage query failed'),
    );
  });

  it('does not retry other database failures', async () => {
    const failure = Object.assign(new Error('permission denied'), { code: '42501' });
    const db = fakeDb([]);
    vi.mocked(db.query).mockImplementation(async (sql) => {
      if (sql.includes('reserve_managed_usage_request_with_limits_microusd')) throw failure;
      return [];
    });

    await expect(reserveManagedUsageRequest(reserveInput(db))).rejects.toMatchObject({
      code: 'billing_unavailable',
    });
    expect(reserveCalls(db)).toHaveLength(1);
  });

  it('logs and refuses, without retrying, a hold the settlement could not book', async () => {
    loggerError.mockClear();
    const db = fakeDb([]);
    vi.mocked(db.query).mockImplementation(async (sql) => {
      if (!sql.includes('reserve_managed_usage_request_with_limits_microusd')) return [];
      return [
        {
          reservation_decision: 'unavailable',
          request_status: 'reserving',
          lease_token: null,
          estimated_cost_microusd: 70000,
          settlement_status: 'pending',
          error_code: '40P01',
        },
      ];
    });

    await expect(reserveManagedUsageRequest(reserveInput(db))).rejects.toMatchObject({
      status: 503,
      code: 'billing_unavailable',
    });
    expect(reserveCalls(db)).toHaveLength(1);
    expect(loggerError).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'reservation',
        decision: 'unavailable',
        errorCode: '40P01',
        requestStatus: 'reserving',
        settlementStatus: 'pending',
      }),
      expect.stringContaining('hold was not booked'),
    );
  });

  it('still answers a weekly limit as the weekly limit, not as billing unavailable', async () => {
    const db = fakeDb([]);
    vi.mocked(db.query).mockImplementation(async (sql) => {
      if (!sql.includes('reserve_managed_usage_request_with_limits_microusd')) return [];
      return [
        {
          reservation_decision: 'weekly_limit',
          request_status: 'declined',
          lease_token: null,
          estimated_cost_microusd: 70000,
          settlement_status: null,
          error_code: 'ROLLING_WEEKLY_LIMIT_REACHED',
        },
      ];
    });

    await expect(reserveManagedUsageRequest(reserveInput(db))).rejects.toMatchObject({
      status: 429,
      code: 'rolling_weekly_limit_reached',
    });
  });

  it('logs the class and code of an unexpected failure before answering billing unavailable', () => {
    loggerError.mockClear();
    const failure = Object.assign(new TypeError('boom'), { code: 'ECONNRESET' });

    const answer = managedUsageFailure(failure, { phase: 'provider_start_mark', userId: 'user_1' });

    expect(answer).toBeInstanceOf(ManagedUsageRequestError);
    expect(answer).toMatchObject({ status: 503, code: 'billing_unavailable' });
    expect(loggerError).toHaveBeenCalledWith(
      {
        phase: 'provider_start_mark',
        userId: 'user_1',
        errorClass: 'TypeError',
        code: 'ECONNRESET',
      },
      expect.stringContaining('unexpected billing failure'),
    );
    const known = new ManagedUsageRequestError('limit', 429, 'rolling_weekly_limit_reached');
    expect(managedUsageFailure(known, { phase: 'usage_reservation' })).toBe(known);
  });

  it('marks provider start and finalizes actual usage with the same identity', async () => {
    const db = fakeDb([]);
    vi.mocked(db.query)
      .mockResolvedValueOnce([{ request_status: 'provider_started', operation_result: 'updated' }])
      .mockResolvedValueOnce([
        {
          request_status: 'completed',
          operation_result: 'finalized',
          settlement_status: 'succeeded',
          actual_cost_microusd: 50000,
        },
      ]);
    const reservation = {
      db,
      userId: 'user_1',
      idempotencyKey: 'external-client:turn_123',
      requestHash: 'c'.repeat(64),
      leaseToken: 'lease-3',
      estimatedCostCents: 7,
    };

    await markManagedUsageProviderStarted(reservation);
    const final = await finalizeManagedUsageRequest({
      ...reservation,
      outcome: 'completed',
      actualCostCents: 5,
      usage: { inputTokens: 10, outputTokens: 5 },
    });

    expect(final).toMatchObject({ requestStatus: 'completed', actualCostCents: 5 });
    expect(db.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('finalize_managed_usage_request_microusd'),
      [
        'user_1',
        'external-client:turn_123',
        'c'.repeat(64),
        'lease-3',
        'completed',
        50_000,
        JSON.stringify({ inputTokens: 10, outputTokens: 5 }),
      ],
    );
  });

  it('carries the reserved quota feature into the settled usage row so unit caps can count it', async () => {
    const db = fakeDb([]);
    vi.mocked(db.query).mockImplementation(async (sql: string) => {
      if (sql.includes('reserve_managed_usage_request_with_limits_microusd')) {
        return [
          {
            reservation_decision: 'acquired',
            request_status: 'reserved',
            lease_token: 'lease-9',
            estimated_cost_microusd: 70000,
            settlement_status: 'succeeded',
            error_code: null,
          },
        ];
      }
      if (sql.includes('finalize_managed_usage_request_microusd')) {
        return [
          {
            request_status: 'completed',
            operation_result: 'finalized',
            settlement_status: 'succeeded',
            actual_cost_microusd: 50000,
          },
        ];
      }
      return [];
    });

    const reservation = await reserveManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'external-client:turn_123',
      requestHash: 'd'.repeat(64),
      provider: 'fixture-provider',
      model: 'fixture-model',
      estimatedCostCents: 7,
      planTier: 'max',
      isFlagship: false,
      quotaFeature: 'computer_use',
    });

    expect(reservation.quotaFeature).toBe('computer_use');

    await finalizeManagedUsageRequest({
      ...reservation,
      outcome: 'completed',
      actualCostCents: 5,
      usage: { inputTokens: 10, outputTokens: 5 },
    });

    const settledUsage = vi
      .mocked(db.query)
      .mock.calls.find(([sql]) =>
        sql.includes('finalize_managed_usage_request_microusd'),
      )?.[1]?.[6];
    expect(JSON.parse(String(settledUsage))).toMatchObject({
      inputTokens: 10,
      outputTokens: 5,
      quotaFeature: 'computer_use',
    });
  });

  it('atomically extends a provider step with the original request and lease identity', async () => {
    const db = fakeDb([
      {
        extension_decision: 'extended',
        request_status: 'provider_started',
        estimated_cost_microusd: 120000,
        settlement_status: 'succeeded',
        error_code: null,
      },
    ]);
    const reservation = {
      db,
      userId: 'user_1',
      idempotencyKey: 'external-client:turn_123',
      requestHash: 'e'.repeat(64),
      leaseToken: 'lease-5',
      estimatedCostMicrousd: 70_000,
      estimatedCostCents: 7,
    };

    await expect(
      reserveManagedUsageProviderStep({
        reservation,
        operationKey: 'provider:2',
        estimatedCostCents: 5,
        planTier: 'premium',
        isFlagship: true,
      }),
    ).resolves.toEqual({
      operationResult: 'extended',
      estimatedCostMicrousd: 120_000,
      estimatedCostCents: 12,
    });
    expect(reservation.estimatedCostMicrousd).toBe(120_000);
    expect(reservation.estimatedCostCents).toBe(12);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('extend_managed_usage_request_provider_step_microusd'),
      [
        'user_1',
        'external-client:turn_123',
        'e'.repeat(64),
        'lease-5',
        'provider:2',
        50_000,
        PREMIUM_FIVE_HOUR_MICROUSD,
        PREMIUM_WEEKLY_MICROUSD,
        PREMIUM_FLAGSHIP_WEEKLY_MICROUSD,
        true,
      ],
    );
  });

  it('fails closed when a provider-step extension reaches the weekly cap', async () => {
    const db = fakeDb([
      {
        extension_decision: 'weekly_limit',
        request_status: 'provider_started',
        estimated_cost_microusd: 70000,
        settlement_status: null,
        error_code: 'ROLLING_WEEKLY_LIMIT_REACHED',
      },
    ]);

    const error = await reserveManagedUsageProviderStep({
      reservation: {
        db,
        userId: 'user_1',
        idempotencyKey: 'external-client:turn_123',
        requestHash: 'f'.repeat(64),
        leaseToken: 'lease-6',
        estimatedCostCents: 7,
      },
      operationKey: 'provider:3',
      estimatedCostCents: 5,
      planTier: 'premium',
      isFlagship: false,
    }).catch((caught) => caught);

    expect(error).toBeInstanceOf(ManagedUsageRequestError);
    expect(error).toMatchObject({ status: 429, code: 'rolling_weekly_limit_reached' });
  });

  it.each([
    [
      'organization_spend_cap',
      'ORGANIZATION_SPEND_CEILING_REACHED',
      'organization_spend_cap_reached',
    ],
    ['declined', 'ORGANIZATION_SPEND_CEILING_REACHED', 'organization_spend_cap_reached'],
    ['declined', 'ORGANIZATION_ACTIVATION_LIMIT_REACHED', 'organization_activation_limit_reached'],
    ['declined', 'ORGANIZATION_BILLING_RESTRICTED', 'organization_billing_restricted'],
  ])(
    'answers a %s step with error %s, first or replayed, with the organization refusal',
    async (decision, errorCode, code) => {
      const db = fakeDb([
        {
          extension_decision: decision,
          request_status: 'provider_started',
          estimated_cost_microusd: 70000,
          settlement_status: null,
          error_code: errorCode,
        },
      ]);

      const error = await reserveManagedUsageProviderStep({
        reservation: {
          db,
          userId: 'user_1',
          idempotencyKey: 'external-client:turn_123',
          requestHash: 'f'.repeat(64),
          leaseToken: 'lease-6',
          estimatedCostCents: 7,
        },
        operationKey: 'provider:3',
        estimatedCostCents: 5,
        planTier: 'enterprise',
        isFlagship: false,
      }).catch((caught) => caught);

      expect(error).toBeInstanceOf(ManagedUsageRequestError);
      expect(error).toMatchObject({ status: 402, code });
    },
  );

  it('still answers a plan decline that is not the organization as out of credits', async () => {
    const db = fakeDb([
      {
        extension_decision: 'declined',
        request_status: 'provider_started',
        estimated_cost_microusd: 70000,
        settlement_status: 'terminal',
        error_code: 'INSUFFICIENT_CREDITS',
      },
    ]);

    const error = await reserveManagedUsageProviderStep({
      reservation: {
        db,
        userId: 'user_1',
        idempotencyKey: 'external-client:turn_123',
        requestHash: 'f'.repeat(64),
        leaseToken: 'lease-6',
        estimatedCostCents: 7,
      },
      operationKey: 'provider:3',
      estimatedCostCents: 5,
      planTier: 'premium',
      isFlagship: false,
    }).catch((caught) => caught);

    expect(error).toMatchObject({ status: 402, code: 'insufficient_credits' });
  });

  it('emits one valid seven-argument finalization function call', async () => {
    const db = fakeDb([
      {
        request_status: 'completed',
        operation_result: 'finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 50000,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'external-client:turn_123',
      requestHash: 'a'.repeat(64),
      leaseToken: 'lease-7',
      estimatedCostCents: 7,
      outcome: 'completed',
      actualCostCents: 5,
    });

    const sql = vi.mocked(db.query).mock.calls[0]?.[0] ?? '';
    expect(sql.match(/\$1::text/g)).toHaveLength(1);
    expect(sql).toMatch(/\$7::jsonb\s*\)/);
  });
});

describe('usage credits switch for fast mode', () => {
  it('reads the payer opt-in even when there is no purchased balance', async () => {
    const db = fakeDb([{ overage_enabled: true, available_microusd: 0 }]);
    await expect(usageCreditsEnabled(db, 'user-1')).resolves.toBe(true);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('where profile.id = $1'), [
      'user-1',
    ]);
  });

  it('does not inherit a workspace owner opt-in when the member holds no row', async () => {
    await expect(usageCreditsEnabled(fakeDb([]), 'user-1')).resolves.toBe(false);
  });

  it.each([false, null, 'true', 1])('fails closed for opt-in value %s', async (enabled) => {
    await expect(
      usageCreditsEnabled(
        fakeDb([{ overage_enabled: enabled, available_microusd: 100_000 }]),
        'user-1',
      ),
    ).resolves.toBe(false);
  });

  it('is off while a purchase is under review, although the switch is on', async () => {
    await expect(
      usageCreditsEnabled(
        fakeDb([{ overage_enabled: true, on_hold: true, available_microusd: 100_000 }]),
        'user-1',
      ),
    ).resolves.toBe(false);
  });

  it('fails closed when the payer state is unavailable', async () => {
    const db = fakeDb([]);
    vi.mocked(db.query).mockRejectedValueOnce(new Error('payer state unavailable'));
    await expect(usageCreditsEnabled(db, 'user-1')).resolves.toBe(false);
  });
});

describe('managed usage settlement feeds the COGS ledger', () => {
  it('records what the settled capability cost, in that capability’s own unit', async () => {
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'completed',
        operation_result: 'finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 140000,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.image.web.turn_1',
      requestHash: 'b'.repeat(64),
      leaseToken: 'lease-1',
      estimatedCostCents: 20,
      provider: 'openai',
      model: 'fixture-image-model',
      quotaFeature: 'image',
      outcome: 'completed',
      actualCostCents: 14,
      usage: { operation: 'image', outputCount: 2 },
    });

    expect(recordSettledProviderCost).toHaveBeenCalledWith({
      userId: 'user_1',
      provider: 'openai',
      model: 'fixture-image-model',
      routeId: 'openai/fixture-image-model',
      actualCostCents: 14,
      providerEstimatedCostMicrousd: 140_000,
      customerCanonicalMicrousd: 140_000,
      sourceRef: `managed_usage:user_1:agi.image.web.turn_1:${'b'.repeat(64)}`,
      taskOutcome: 'delivered',
      taskRef: 'b'.repeat(64),
      usage: { operation: 'image', outputCount: 2, quotaFeature: 'image' },
    });
  });

  it('attributes the settled cost to its product area, project and session', async () => {
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'completed',
        operation_result: 'finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 50000,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_2',
      requestHash: 'c'.repeat(64),
      leaseToken: 'lease-2',
      estimatedCostCents: 10,
      provider: 'openai',
      model: 'fixture-chat-model',
      attribution: {
        workload: 'work',
        projectId: '22222222-2222-4222-8222-222222222222',
        sessionId: '33333333-3333-4333-8333-333333333333',
      },
      outcome: 'completed',
      actualCostCents: 5,
      usage: { operation: 'chat' },
    });

    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        workload: 'work',
        projectId: '22222222-2222-4222-8222-222222222222',
        sessionId: '33333333-3333-4333-8333-333333333333',
        usage: expect.objectContaining({
          workload: 'work',
          projectId: '22222222-2222-4222-8222-222222222222',
          sessionId: '33333333-3333-4333-8333-333333333333',
        }),
      }),
    );
    const persistedUsage = JSON.parse(
      String((vi.mocked(db.query).mock.calls[0]?.[1] as unknown[])[6]),
    ) as Record<string, unknown>;
    expect(persistedUsage).toMatchObject({ workload: 'work', operation: 'chat' });
  });

  it('drops an attribution value that is not a known workload or a safe identifier', async () => {
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'completed',
        operation_result: 'finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 50000,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_3',
      requestHash: 'd'.repeat(64),
      leaseToken: 'lease-3',
      estimatedCostCents: 10,
      provider: 'openai',
      model: 'fixture-chat-model',
      attribution: { workload: 'mining' as never, projectId: "x' or 1=1" },
      outcome: 'completed',
      actualCostCents: 5,
      usage: { operation: 'chat' },
    });

    const args = recordSettledProviderCost.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(args).not.toHaveProperty('workload');
    expect(args).not.toHaveProperty('projectId');
  });

  it('settles the delivered work late when a turn finishes after recovery reclaimed it', async () => {
    settleCreditsDurably.mockClear();
    const db = fakeDb([
      {
        request_status: 'outcome_unknown',
        operation_result: 'already_finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 0,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_late',
      requestHash: 'c'.repeat(64),
      leaseToken: 'lease-late',
      estimatedCostCents: 20,
      provider: 'anthropic',
      model: 'fixture-model',
      quotaFeature: 'chat',
      outcome: 'completed',
      actualCostCents: 31,
    });

    expect(settleCreditsDurably).toHaveBeenCalledWith(
      {
        userId: 'user_1',
        amountMicrousd: 310_000,
        description: 'Managed usage late settlement after recovery',
        metadata: {
          idempotency_key: 'agi.chat.web.turn_late',
          request_hash: 'c'.repeat(64),
          is_late_settlement: true,
          quotaFeature: 'chat',
        },
        idempotencyKey: `user_1:reconciliation:agi.chat.web.turn_late:late`,
      },
      db,
    );
  });

  it('charges only what a late turn cost beyond the spend recovery already settled', async () => {
    settleCreditsDurably.mockClear();
    const db = fakeDb([
      {
        request_status: 'outcome_unknown',
        operation_result: 'already_finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 250_000,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_late_partial',
      requestHash: 'c'.repeat(64),
      leaseToken: 'lease-late',
      estimatedCostCents: 40,
      provider: 'anthropic',
      model: 'fixture-model',
      outcome: 'completed',
      actualCostMicrousd: 310_000,
    });

    expect(settleCreditsDurably).toHaveBeenCalledWith(
      expect.objectContaining({ amountMicrousd: 60_000 }),
      db,
    );

    settleCreditsDurably.mockClear();
    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_late_covered',
      requestHash: 'c'.repeat(64),
      leaseToken: 'lease-late',
      estimatedCostCents: 40,
      provider: 'anthropic',
      model: 'fixture-model',
      outcome: 'completed',
      actualCostMicrousd: 240_000,
    });
    expect(settleCreditsDurably).not.toHaveBeenCalled();
  });

  it('leaves a recovered failure and a zero-cost recovery unsettled', async () => {
    settleCreditsDurably.mockClear();
    const db = fakeDb([
      {
        request_status: 'outcome_unknown',
        operation_result: 'already_finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 0,
      },
    ]);

    const base = {
      db,
      userId: 'user_1',
      requestHash: 'd'.repeat(64),
      leaseToken: 'lease-late',
      estimatedCostCents: 20,
      provider: 'anthropic',
      model: 'fixture-model',
    } as const;

    await finalizeManagedUsageRequest({
      ...base,
      idempotencyKey: 'agi.chat.web.turn_late_failed',
      outcome: 'failed',
      actualCostCents: 31,
    });
    await finalizeManagedUsageRequest({
      ...base,
      idempotencyKey: 'agi.chat.web.turn_late_free',
      outcome: 'completed',
      actualCostCents: 0,
    });

    expect(settleCreditsDurably).not.toHaveBeenCalled();
  });

  it('never throws out of finalize when the late settlement cannot be enqueued', async () => {
    settleCreditsDurably.mockClear();
    settleCreditsDurably.mockRejectedValueOnce(new Error('insufficient balance'));
    const db = fakeDb([
      {
        request_status: 'outcome_unknown',
        operation_result: 'already_finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 0,
      },
    ]);

    await expect(
      finalizeManagedUsageRequest({
        db,
        userId: 'user_1',
        idempotencyKey: 'agi.chat.web.turn_late_broke',
        requestHash: 'f'.repeat(64),
        leaseToken: 'lease-late',
        estimatedCostCents: 20,
        provider: 'anthropic',
        model: 'fixture-model',
        outcome: 'completed',
        actualCostCents: 31,
      }),
    ).resolves.toMatchObject({ requestStatus: 'outcome_unknown' });
  });

  it('records the absorbed provider cost when a turn finishes after recovery reclaimed it', async () => {
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'outcome_unknown',
        operation_result: 'already_finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 0,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_late',
      requestHash: 'c'.repeat(64),
      leaseToken: 'lease-late',
      estimatedCostCents: 20,
      provider: 'anthropic',
      model: 'fixture-model',
      outcome: 'completed',
      actualCostCents: 31,
    });

    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'anthropic',
        taskOutcome: 'undelivered',
        sourceRef: `managed_usage:user_1:agi.chat.web.turn_late:${'c'.repeat(64)}`,
      }),
    );
  });

  it('finalizes a failed-over turn with the serving route, not the reserved one', async () => {
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'completed',
        operation_result: 'finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 110000,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_failover',
      requestHash: 'e'.repeat(64),
      leaseToken: 'lease-failover',
      estimatedCostCents: 20,
      provider: 'anthropic',
      model: 'reserved-model',
      routeId: 'anthropic/reserved-model',
      outcome: 'completed',
      actualCostCents: 11,
      usage: {
        inputTokens: 100,
        outputTokens: 20,
        providerCallObservations: [
          { provider: 'anthropic', model: 'reserved-model', inputTokens: 40, outputTokens: 8 },
          { provider: 'open_router', model: 'served-model', inputTokens: 60, outputTokens: 12 },
        ],
      },
    });

    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'open_router',
        model: 'served-model',
        routeId: 'open_router/served-model',
      }),
    );

    const finalizeCallArgs = vi.mocked(db.query).mock.calls[0]?.[1] as unknown[];
    const finalizedUsage = JSON.parse(String(finalizeCallArgs[6]));
    expect(finalizedUsage).toMatchObject({
      servedProvider: 'open_router',
      servedModel: 'served-model',
      servedRouteId: 'open_router/served-model',
      reservedProvider: 'anthropic',
      reservedModel: 'reserved-model',
      reservedRouteId: 'anthropic/reserved-model',
    });
  });

  it('prefers an explicit observation route id over the raw provider/model reconstruction', async () => {
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'completed',
        operation_result: 'finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 70000,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_gateway',
      requestHash: 'f'.repeat(64),
      leaseToken: 'lease-gateway',
      estimatedCostCents: 10,
      provider: 'anthropic',
      model: 'served-model',
      routeId: 'anthropic/served-model',
      outcome: 'completed',
      actualCostCents: 7,
      usage: {
        inputTokens: 50,
        outputTokens: 10,
        providerCallObservations: [
          {
            provider: 'openrouter',
            model: 'served-model',
            routeId: 'open_router/served-model',
            inputTokens: 50,
            outputTokens: 10,
          },
        ],
      },
    });

    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'openrouter',
        model: 'served-model',
        routeId: 'open_router/served-model',
      }),
    );
  });

  it('records the cost of work the client never confirmed receiving as undelivered', async () => {
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'outcome_unknown',
        operation_result: 'finalized',
        settlement_status: 'terminal',
        actual_cost_microusd: 90000,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_9',
      requestHash: 'c'.repeat(64),
      leaseToken: 'lease-9',
      estimatedCostCents: 12,
      provider: 'openai',
      model: 'fixture-chat-model',
      outcome: 'completed',
      actualCostCents: 9,
      usage: { inputTokens: 100, outputTokens: 20 },
    });

    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({ taskOutcome: 'undelivered', taskRef: 'c'.repeat(64) }),
    );
  });

  it('records a stopped turn that was charged as stopped, not delivered (E2E-66)', async () => {
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'completed',
        operation_result: 'finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 60_000,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_stopped',
      requestHash: 'e'.repeat(64),
      leaseToken: 'lease-1',
      estimatedCostCents: 20,
      provider: 'openai',
      model: 'fixture-chat-model',
      outcome: 'completed',
      actualCostMicrousd: 60_000,
      stopped: true,
    });

    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({ taskOutcome: 'stopped', customerCanonicalMicrousd: 60_000 }),
    );
  });

  it('records what a failed turn still cost the company as absorbed, charging the user nothing', async () => {
    counters.store = createMemoryKeyValueStore();
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'released',
        operation_result: 'finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 0,
      },
    ]);
    const finalized = vi.mocked(db.query).getMockImplementation();
    vi.mocked(db.query).mockImplementation(async (sql: string, params?: unknown[]) =>
      sql.includes('book_managed_usage_absorbed_cost_microusd')
        ? [{ operation_result: 'booked', granted_microusd: 31_250 }]
        : (finalized?.(sql, params) ?? []),
    );

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_failed',
      requestHash: 'f'.repeat(64),
      leaseToken: 'lease-1',
      estimatedCostCents: 20,
      provider: 'openai',
      model: 'fixture-chat-model',
      outcome: 'failed',
      actualCostMicrousd: 0,
      absorbedProviderCostMicrousd: 31_250,
      absorbedReason: 'provider_failed_after_output',
    });

    expect(recordSettledProviderCost).toHaveBeenCalledTimes(1);
    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        providerEstimatedCostMicrousd: 31_250,
        customerCanonicalMicrousd: 0,
        taskOutcome: 'undelivered',
        sourceRef: `absorbed_managed_usage:user_1:agi.chat.web.turn_failed:${'f'.repeat(64)}`,
        usage: expect.objectContaining({ absorbedReason: 'provider_failed_after_output' }),
      }),
    );
  });

  it('charges a failed turn its cost, within its hold, when the day cannot be counted', async () => {
    counters.store = null;
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'completed',
        operation_result: 'finalized',
        settlement_status: 'succeeded',
        actual_cost_microusd: 20_000,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_over_day',
      requestHash: 'f'.repeat(64),
      leaseToken: 'lease-1',
      estimatedCostCents: 2,
      provider: 'openai',
      model: 'fixture-chat-model',
      outcome: 'failed',
      actualCostMicrousd: 0,
      absorbedProviderCostMicrousd: 31_250,
      absorbedReason: 'provider_failed_after_output',
    });

    const settlement = vi
      .mocked(db.query)
      .mock.calls.find(([sql]) => String(sql).includes('finalize_managed_usage_request'));
    expect(settlement?.[1]?.slice(4, 6)).toEqual(['completed', 20_000]);
    expect(recordSettledProviderCost).toHaveBeenCalledTimes(1);
    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        providerEstimatedCostMicrousd: 31_250,
        customerCanonicalMicrousd: 20_000,
        sourceRef: `managed_usage:user_1:agi.chat.web.turn_over_day:${'f'.repeat(64)}`,
      }),
    );
  });

  it('books absorbed spend against the turn cap and records only what the cap granted', async () => {
    recordSettledProviderCost.mockClear();
    const query = vi.fn(async () => [
      { operation_result: 'capped', granted_microusd: 4_000, cap_microusd: 50_000 },
    ]);
    const booking = await recordAbsorbedManagedUsage({
      reservation: {
        db: { query } as unknown as DatabaseAdapter,
        userId: 'user_1',
        idempotencyKey: 'agi.chat.web.turn_retried',
        requestHash: 'a'.repeat(64),
        provider: 'openai',
        model: 'fixture-chat-model',
      },
      attemptRef: 'provider:1:1',
      reason: 'attempt_retried',
      providerCostMicrousd: 10_000,
    });

    expect(booking).toEqual({
      grantedMicrousd: 4_000,
      beyondCapMicrousd: 6_000,
      outcome: 'capped',
    });
    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        providerEstimatedCostMicrousd: 4_000,
        customerCanonicalMicrousd: 0,
        taskOutcome: 'undelivered',
        sourceRef: `absorbed_managed_usage:user_1:agi.chat.web.turn_retried:${'a'.repeat(64)}:provider:1:1`,
        usage: expect.objectContaining({
          absorbedReason: 'attempt_retried',
          absorbedBeyondCapMicrousd: 6_000,
        }),
      }),
    );
  });

  it('writes no second row for an attempt already booked', async () => {
    recordSettledProviderCost.mockClear();
    const query = vi.fn(async () => [{ operation_result: 'already_booked', granted_microusd: 0 }]);
    await recordAbsorbedManagedUsage({
      reservation: {
        db: { query } as unknown as DatabaseAdapter,
        userId: 'user_1',
        idempotencyKey: 'agi.chat.web.turn_retried',
        requestHash: 'a'.repeat(64),
      },
      attemptRef: 'provider:1:1',
      reason: 'attempt_retried',
      providerCostMicrousd: 10_000,
    });
    expect(recordSettledProviderCost).not.toHaveBeenCalled();
  });

  it('records the hold as the charge and the rest as uncollected when settlement above the hold is refused', async () => {
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'completed',
        operation_result: 'finalized',
        settlement_status: 'terminal',
        actual_cost_microusd: 260_000,
        error_code: 'BILLING_PERIOD_LIMIT_REACHED',
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_over',
      requestHash: 'a'.repeat(64),
      leaseToken: 'lease-1',
      estimatedCostMicrousd: 200_000,
      estimatedCostCents: 20,
      provider: 'openai',
      model: 'fixture-chat-model',
      outcome: 'completed',
      actualCostMicrousd: 260_000,
      providerCostMicrousd: 180_000,
    });

    expect(recordSettledProviderCost).toHaveBeenCalledWith(
      expect.objectContaining({
        providerEstimatedCostMicrousd: 180_000,
        customerCanonicalMicrousd: 200_000,
        taskOutcome: 'delivered',
        usage: expect.objectContaining({
          uncollectedMicrousd: 60_000,
          uncollectedReason: 'settlement_refused_above_hold',
        }),
      }),
    );
  });

  it('does not bill the ledger for a released reservation', async () => {
    recordSettledProviderCost.mockClear();
    const db = fakeDb([
      {
        request_status: 'released',
        operation_result: 'finalized',
        settlement_status: null,
        actual_cost_microusd: 0,
      },
    ]);

    await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.image.web.turn_2',
      requestHash: 'c'.repeat(64),
      leaseToken: 'lease-1',
      estimatedCostCents: 20,
      provider: 'openai',
      model: 'fixture-image-model',
      outcome: 'failed',
      actualCostCents: 0,
    });

    expect(recordSettledProviderCost).not.toHaveBeenCalled();
  });

  /**
   * A turn that is cancelled arrives here as a failed outcome, and the caller
   * still knows what the provider had produced by then. Billing that would
   * charge for work the user stopped and never received, and a task cancelled
   * halfway would keep costing exactly as much as one that ran to the end.
   */
  it('bills a cancelled turn nothing however much the caller reports it consumed', async () => {
    const db = fakeDb([
      {
        request_status: 'released',
        operation_result: 'finalized',
        settlement_status: null,
        actual_cost_microusd: 0,
      },
    ]);

    const finalization = await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_cancelled',
      requestHash: 'd'.repeat(64),
      leaseToken: 'lease-1',
      estimatedCostCents: 400,
      provider: 'openai',
      model: 'fixture-model',
      outcome: 'failed',
      actualCostMicrousd: 3_500_000,
      providerCostMicrousd: 3_500_000,
    });

    const finalizeCall = vi.mocked(db.query).mock.calls.at(-1);
    const params = finalizeCall?.[1] as unknown[];
    expect(params[4]).toBe('failed');
    expect(params[5]).toBe(0);
    expect(finalization.actualCostMicrousd).toBe(0);
    expect(recordSettledProviderCost).not.toHaveBeenCalled();
  });

  it('settles a cancelled turn once, so a retried cancellation changes nothing', async () => {
    const db = fakeDb([
      {
        request_status: 'released',
        operation_result: 'already_finalized',
        settlement_status: null,
        actual_cost_microusd: 0,
      },
    ]);

    const finalization = await finalizeManagedUsageRequest({
      db,
      userId: 'user_1',
      idempotencyKey: 'agi.chat.web.turn_cancelled',
      requestHash: 'd'.repeat(64),
      leaseToken: 'lease-1',
      estimatedCostCents: 400,
      provider: 'openai',
      model: 'fixture-model',
      outcome: 'failed',
      actualCostMicrousd: 3_500_000,
    });

    expect(finalization.operationResult).toBe('already_finalized');
    expect(finalization.actualCostMicrousd).toBe(0);
    expect(recordSettledProviderCost).not.toHaveBeenCalled();
  });
});

describe('resolveManagedQuotaRecovery', () => {
  it('offers a top-up for a self-serve stripe-billed plan cleared by credits', () => {
    expect(
      resolveManagedQuotaRecovery({
        code: 'rolling_weekly_limit_reached',
        planTier: 'premium',
        billedByStripe: true,
      }),
    ).toEqual({ action: 'top_up', href: TOP_UP_HREF });
  });

  it('offers an upgrade when the block does not clear by credits but a higher tier exists', () => {
    expect(
      resolveManagedQuotaRecovery({
        code: 'free_trial_token_budget_reached',
        planTier: 'free',
        billedByStripe: false,
      }),
    ).toEqual({ action: 'upgrade', href: UPGRADE_HREF });
  });

  it('falls back to view usage when there is no upgrade path and no credits path', () => {
    expect(
      resolveManagedQuotaRecovery({
        code: 'rate_limit_exceeded',
        planTier: 'ultra',
        billedByStripe: true,
      }),
    ).toEqual({ action: 'view_usage', href: USAGE_HREF });
  });

  it('sends a lapsed plan billed by Stripe to Manage billing', () => {
    expect(
      resolveManagedQuotaRecovery({
        code: BILLING_PERIOD_NOT_RENEWED_CODE,
        planTier: 'premium',
        billedByStripe: true,
      }),
    ).toEqual({ action: 'manage_billing', href: TOP_UP_HREF });
  });

  it('sends a lapsed plan with no Stripe subscription to Contact support', () => {
    expect(
      resolveManagedQuotaRecovery({
        code: BILLING_PERIOD_NOT_RENEWED_CODE,
        planTier: 'ultra',
        billedByStripe: false,
      }),
    ).toEqual({ action: 'contact_support', href: BLOCK_APPEAL_PATH });
  });

  it('returns null for a code the catalog does not classify', () => {
    expect(
      resolveManagedQuotaRecovery({
        code: 'not_a_real_code',
        planTier: 'premium',
        billedByStripe: true,
      }),
    ).toBeNull();
  });

  it('routes an enterprise contract to support instead of a self-serve top-up', () => {
    expect(
      resolveManagedQuotaRecovery({
        code: 'rolling_weekly_limit_reached',
        planTier: 'enterprise',
        billedByStripe: true,
      }),
    ).toEqual({ action: 'contact_support', href: BLOCK_APPEAL_PATH });
  });

  it('routes an enterprise contract to support even when the block offers no upgrade cta', () => {
    expect(
      resolveManagedQuotaRecovery({
        code: 'rate_limit_exceeded',
        planTier: 'enterprise',
        billedByStripe: false,
      }),
    ).toEqual({ action: 'contact_support', href: BLOCK_APPEAL_PATH });
  });
});

type KeyValueModule = typeof import('@/lib/server/key-value');
type ImportedModule0 = typeof import('@/lib/services/usage-limit-promotion-service');

describe('modelExceedsRemainingUsageRefusal', () => {
  const base = {
    billedByStripe: false,
    seatHolder: false,
    upgradesOpen: true,
    modelLabel: 'Strong Model',
    alternativeLabel: 'Light Model',
  };

  it('keeps the Stripe-billed individual plan offer of a switch and usage credits', () => {
    const refusal = modelExceedsRemainingUsageRefusal({
      ...base,
      planTier: 'premium',
      billedByStripe: true,
    });
    expect(refusal.recovery).toEqual({ action: 'top_up', href: TOP_UP_HREF });
    expect(refusal.message).toBe(
      'Your plan usage left cannot cover Strong Model. Switch to Light Model or add usage credits.',
    );
  });

  it('offers an upgrade only while upgrades are open and a higher plan exists', () => {
    const open = modelExceedsRemainingUsageRefusal({ ...base, planTier: 'premium' });
    expect(open.recovery).toEqual({ action: 'upgrade', href: UPGRADE_HREF });
    expect(open.message).toContain('Switch to Light Model or upgrade.');

    const closed = modelExceedsRemainingUsageRefusal({
      ...base,
      planTier: 'premium',
      upgradesOpen: false,
    });
    expect(closed.recovery).toEqual({ action: 'view_usage', href: USAGE_HREF });
    expect(closed.message).not.toMatch(/upgrade/i);
    expect(closed.message).toContain('Switch to Light Model.');
  });

  it('never offers an upgrade or credits on Enterprise, and names who manages the plan', () => {
    const refusal = modelExceedsRemainingUsageRefusal({ ...base, planTier: 'enterprise' });
    expect(refusal.recovery).toEqual({ action: 'contact_support', href: BLOCK_APPEAL_PATH });
    expect(refusal.message).toBe(
      'Your plan usage left cannot cover Strong Model. Switch to Light Model or ask whoever manages your plan.',
    );
  });

  it.each(['team', 'team_premium'])(
    'never offers a %s seat member the purchase its owner Stripe subscription would allow',
    (planTier) => {
      const refusal = modelExceedsRemainingUsageRefusal({
        ...base,
        planTier,
        seatHolder: true,
        billedByStripe: true,
      });
      expect(refusal.recovery).toEqual({ action: 'view_usage', href: USAGE_HREF });
      expect(refusal.message).toContain('ask whoever manages your plan');
      expect(refusal.message).not.toMatch(/add usage credits|upgrade/i);
    },
  );
});

describe('planUsageRecovery', () => {
  it.each([
    'rolling_weekly_limit_reached',
    'rolling_five_hour_limit_reached',
    'insufficient_credits',
  ])('offers a Team seat member no purchase for %s, where its owner would get one', (code) => {
    const subject = { planTier: 'team', billedByStripe: true, upgradesOpen: true };
    expect(planUsageRecovery(code, { ...subject, seatHolder: false })?.action).toBe('top_up');
    expect(planUsageRecovery(code, { ...subject, seatHolder: true })).toEqual({
      action: 'view_usage',
      href: USAGE_HREF,
    });
  });
});

describe('periodUsageExhaustedRefusal', () => {
  const subject = { billedByStripe: false, seatHolder: false, upgradesOpen: true };

  it('keeps credits for a Stripe-billed individual plan', () => {
    const refusal = periodUsageExhaustedRefusal('monthly_limit_exceeded', {
      ...subject,
      planTier: 'max',
      billedByStripe: true,
    });
    expect(refusal.recovery).toEqual({ action: 'top_up', href: TOP_UP_HREF });
    expect(refusal.message).toBe('Plan usage is used up. Add usage credits or wait for the reset.');
  });

  it('names who manages an Enterprise plan and offers no purchase', () => {
    const refusal = periodUsageExhaustedRefusal('monthly_limit_exceeded', {
      ...subject,
      planTier: 'enterprise',
    });
    expect(refusal.recovery).toEqual({ action: 'contact_support', href: BLOCK_APPEAL_PATH });
    expect(refusal.message).toBe(
      'Plan usage is used up. Wait for the reset or ask whoever manages your plan.',
    );
  });

  it.each([
    ['monthly_limit_exceeded', 'team'],
    ['monthly_limit_exceeded', 'enterprise'],
    ['insufficient_credits', 'team'],
    ['insufficient_credits', 'team_premium'],
  ])('keeps the %s refusal for a %s seat member to two short sentences', (code, planTier) => {
    const refusal = periodUsageExhaustedRefusal(code, {
      ...subject,
      planTier,
      seatHolder: true,
      billedByStripe: true,
    });
    expect(refusal.message.split('. ')).toHaveLength(2);
    expect(refusal.message.length).toBeLessThanOrEqual(110);
    expect(refusal.message).not.toMatch(/add usage credits|upgrade|buy/i);
  });

  it('drops the upgrade while upgrades are closed', () => {
    const refusal = periodUsageExhaustedRefusal('monthly_limit_exceeded', {
      ...subject,
      planTier: 'premium',
      upgradesOpen: false,
    });
    expect(refusal.message).not.toMatch(/upgrade/i);
    expect(refusal.recovery).toEqual({ action: 'view_usage', href: USAGE_HREF });
  });
});

describe('managedUsageRefusalFor', () => {
  const ledger = (message: string, status: number, code: string) => {
    const error = new ManagedUsageRequestError(message, status, code);
    error.limitContext = { resetsAt: '2026-08-01T00:00:00.000Z', alternativeModel: null };
    return error;
  };
  const declined = () =>
    ledger('Plan usage is used up. Wait for the reset.', 402, 'insufficient_credits');
  const fiveHour = () =>
    ledger('5-hour limit reached. Wait for the reset.', 429, 'rolling_five_hour_limit_reached');
  const weekly = () =>
    ledger('Weekly limit reached. Wait for the reset.', 429, 'rolling_weekly_limit_reached');
  const teamSeat = planUsageRefusalSubject({
    subscription: {
      plan_tier: 'team',
      stripe_subscription_id: 'owner-stripe-sub',
      seat_source: { organizationId: 'org-1', ownerUserId: 'owner-1' },
    },
    upgradesOpen: true,
  });
  const stripePro = planUsageRefusalSubject({
    subscription: { plan_tier: 'premium', stripe_subscription_id: 'stripe-sub' },
    upgradesOpen: true,
  });
  const storePro = (upgradesOpen: boolean) =>
    planUsageRefusalSubject({ subscription: { plan_tier: 'premium' }, upgradesOpen });

  it('offers a Team seat member no purchase on a spent period, wherever the reset is not shown', () => {
    const refusal = managedUsageRefusalFor(declined(), teamSeat, { resetShown: false });
    expect(refusal.error.message).toBe(
      'Plan usage is used up. Wait for the reset or ask whoever manages your plan.',
    );
    expect(refusal.recovery).toEqual({ action: 'view_usage', href: USAGE_HREF });
    expect(refusal.error.limitContext?.resetsAt).toBe('2026-08-01T00:00:00.000Z');
  });

  it.each([
    [fiveHour, '5-hour limit reached. Ask whoever manages your plan.'],
    [weekly, 'Weekly limit reached. Ask whoever manages your plan.'],
  ])('offers a Team seat member no upgrade on a rolling window', (error, message) => {
    const refusal = managedUsageRefusalFor(error(), teamSeat, { resetShown: true });
    expect(refusal.error.message).toBe(message);
    expect(refusal.recovery).toEqual({ action: 'view_usage', href: USAGE_HREF });
  });

  it('names who manages an Enterprise plan on a rolling window and offers no purchase', () => {
    const refusal = managedUsageRefusalFor(
      weekly(),
      planUsageRefusalSubject({ subscription: { plan_tier: 'enterprise' }, upgradesOpen: true }),
      { resetShown: true },
    );
    expect(refusal.error.message).toBe('Weekly limit reached. Ask whoever manages your plan.');
    expect(refusal.recovery).toEqual({ action: 'contact_support', href: BLOCK_APPEAL_PATH });
  });

  it('keeps the Free program reason through the rewording, and sends none for a plain limit', () => {
    const refused = fiveHour();
    refused.freeReason = 'public_budget_exhausted';
    const worded = managedUsageRefusalFor(refused, teamSeat, { resetShown: true }).error;
    expect(createManagedUsageErrorBody(worded, 'insufficient_quota').error).toMatchObject({
      free_reason: 'public_budget_exhausted',
    });
    expect(createManagedUsageErrorBody(fiveHour(), 'insufficient_quota').error).not.toHaveProperty(
      'free_reason',
    );
  });

  it('keeps the purchase an individual plan can make itself', () => {
    const refusal = managedUsageRefusalFor(fiveHour(), stripePro, { resetShown: true });
    expect(refusal.error.message).toBe('5-hour limit reached. Add usage credits to keep going.');
    expect(refusal.recovery).toEqual({ action: 'top_up', href: TOP_UP_HREF });
  });

  it('offers an upgrade only while upgrades are open to the account', () => {
    const open = managedUsageRefusalFor(declined(), storePro(true), { resetShown: true });
    expect(open.error.message).toBe('Plan usage is used up. Upgrade to keep going.');
    expect(open.recovery).toEqual({ action: 'upgrade', href: UPGRADE_HREF });

    const closed = managedUsageRefusalFor(declined(), storePro(false), { resetShown: false });
    expect(closed.error.message).toBe('Plan usage is used up. Wait for the reset.');
    expect(closed.recovery).toEqual({ action: 'view_usage', href: USAGE_HREF });
  });

  const withCredits = (
    error: ManagedUsageRequestError,
    state: 'spent' | 'switched_off',
    selfServe: boolean,
  ) => {
    error.usageCredits = { state, selfServe };
    return error;
  };
  const creditsSpent = () => withCredits(declined(), 'spent', true);
  const creditsOff = () => withCredits(fiveHour(), 'switched_off', true);
  const creditsManaged = () => withCredits(weekly(), 'switched_off', false);

  it('words a refusal for spent or switched-off usage credits as one short line', () => {
    const spent = managedUsageRefusalFor(creditsSpent(), stripePro, { resetShown: true });
    expect(spent.error.message).toBe('Plan usage is used up. Add usage credits to keep going.');
    expect(spent.recovery).toEqual({ action: 'top_up', href: TOP_UP_HREF });

    const off = managedUsageRefusalFor(creditsOff(), stripePro, { resetShown: true });
    expect(off.error.message).toBe('5-hour limit reached. Turn on credits to keep going.');
    expect(off.recovery).toEqual({ action: 'top_up', href: TOP_UP_HREF });

    const waiting = managedUsageRefusalFor(creditsOff(), stripePro, { resetShown: false });
    expect(waiting.error.message).toBe(
      '5-hour limit reached. Turn on credits or wait for the reset.',
    );
  });

  it.each([true, false])(
    'gives a store-billed self-serve account the Billing recovery its words name (upgrades open: %s)',
    (upgradesOpen) => {
      const off = managedUsageRefusalFor(creditsOff(), storePro(upgradesOpen), {
        resetShown: true,
      });
      expect(off.error.message).toBe('5-hour limit reached. Turn on credits to keep going.');
      expect(off.recovery).toEqual({ action: 'top_up', href: TOP_UP_HREF });

      const spent = managedUsageRefusalFor(creditsSpent(), storePro(upgradesOpen), {
        resetShown: true,
      });
      expect(spent.error.message).toBe('Plan usage is used up. Add usage credits to keep going.');
      expect(spent.recovery).toEqual({ action: 'top_up', href: TOP_UP_HREF });
    },
  );

  it('offers no credits to a plan whose billing someone else manages', () => {
    const seat = managedUsageRefusalFor(creditsOff(), teamSeat, { resetShown: true });
    expect(seat.error.message).toBe('5-hour limit reached. Ask whoever manages your plan.');
    expect(seat.recovery).toEqual({ action: 'view_usage', href: USAGE_HREF });

    const managed = managedUsageRefusalFor(creditsManaged(), stripePro, { resetShown: false });
    expect(managed.error.message).toBe(
      'Weekly limit reached. Wait for the reset or ask whoever manages your plan.',
    );
    expect(managed.recovery).toEqual({ action: 'view_usage', href: USAGE_HREF });
  });

  it('words the refusal with no purchase at all for a surface that may sell nothing', () => {
    const plain = managedUsageRefusalFor(declined(), storePro(true), {
      resetShown: false,
      purchaseOffered: false,
    });
    expect(plain.error.message).toBe('Plan usage is used up. Wait for the reset.');

    for (const credits of [creditsSpent, creditsOff]) {
      const reworded = managedUsageRefusalFor(credits(), stripePro, {
        resetShown: false,
        purchaseOffered: false,
      });
      expect(reworded.error.message).toMatch(/^[^.]+\. Wait for the reset\.$/);
    }
  });

  it('leaves a refusal that is not about plan usage as it is, with no recovery', () => {
    const conflict = new ManagedUsageRequestError(
      'Used for another body.',
      409,
      'idempotency_conflict',
    );
    const refusal = managedUsageRefusalFor(conflict, teamSeat, { resetShown: false });
    expect(refusal.error).toBe(conflict);
    expect(refusal.recovery).toBeNull();
  });

  it('keeps a seat member on Billing, a recovery outside the chat, when the owner period lapsed', () => {
    expect(planUsageRecovery(BILLING_PERIOD_NOT_RENEWED_CODE, teamSeat)).toEqual({
      action: 'manage_billing',
      href: TOP_UP_HREF,
    });
  });

  // Principle 13 of the experience contract: a notice fits one line. The web
  // composer shows the refusal with the longest reset label beside it.
  const ONE_LINE_MAX_CHARS = 80;
  const LONGEST_RESET_LABEL = ' Resets in 23 hr 59 min.';
  const subjects = [
    teamSeat,
    stripePro,
    storePro(true),
    storePro(false),
    planUsageRefusalSubject({ subscription: { plan_tier: 'enterprise' }, upgradesOpen: true }),
  ];
  it.each([declined, fiveHour, weekly, creditsSpent, creditsOff, creditsManaged])(
    'fits every account on one line with its reset label',
    (error) => {
      for (const subject of subjects) {
        const shown = managedUsageRefusalFor(error(), subject, { resetShown: true });
        expect(`${shown.error.message}${LONGEST_RESET_LABEL}`.length).toBeLessThanOrEqual(
          ONE_LINE_MAX_CHARS,
        );
        const alone = managedUsageRefusalFor(error(), subject, { resetShown: false });
        expect(alone.error.message.length).toBeLessThanOrEqual(ONE_LINE_MAX_CHARS);
      }
    },
  );
});
