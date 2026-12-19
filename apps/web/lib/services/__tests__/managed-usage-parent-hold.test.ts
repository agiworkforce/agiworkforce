import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

type PromotionModule = typeof import('@/lib/services/usage-limit-promotion-service');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<PromotionModule>()),
  resolvePromotionalCaps: vi.fn(async ({ caps }: { caps: unknown }) => caps),
}));

import {
  reserveManagedUsageProviderStep,
  reserveManagedUsageRequest,
  resetManagedUsageLedgerProbeForTests,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';

/** A database at 0429 or later when `recordsSpend`, otherwise one at 0425 to 0428. */
function fakeDb(recordsSpend = true): DatabaseAdapter {
  return {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('to_regprocedure')) return [{ records_spend: recordsSpend }];
      if (sql.includes('record_managed_usage_observed_cost_microusd')) {
        return [{ operation_result: 'recorded', observed_cost_microusd: 0 }];
      }
      if (sql.includes('extend_managed_usage_request_provider_step_microusd')) {
        return [
          {
            extension_decision: 'extended',
            request_status: 'provider_started',
            estimated_cost_microusd: 20_000,
          },
        ];
      }
      return [
        {
          reservation_decision: 'acquired',
          request_status: 'reserved',
          lease_token: 'lease-1',
          estimated_cost_microusd: 10_000,
          is_overage: false,
        },
      ];
    }),
    execute: vi.fn(),
    transaction: vi.fn(),
    withUser: vi.fn(),
    dispose: vi.fn(),
  } as unknown as DatabaseAdapter;
}

const RESERVATION = {
  userId: 'user_1',
  idempotencyKey: 'agi.e2b.compute.sandbox-1',
  requestHash: 'c'.repeat(64),
  provider: 'e2b',
  model: 'template-1',
  estimatedCostMicrousd: 10_000,
  leaseToken: 'lease-1',
  planTier: 'premium',
  isFlagship: false,
};

function admissionCall(db: DatabaseAdapter) {
  return vi
    .mocked(db.query)
    .mock.calls.find(([sql]) => sql.includes('reserve_managed_usage_request_with_limits_microusd'));
}

beforeEach(() => {
  resetManagedUsageLedgerProbeForTests();
});

describe('a request admitted inside another in-flight request', () => {
  it("passes the parent's key so the parent counts at its recorded spend", async () => {
    const db = fakeDb();
    await reserveManagedUsageRequest({
      ...RESERVATION,
      db,
      parentIdempotencyKey: 'agi.chat.web.send.turn-1',
    });

    const call = admissionCall(db);
    expect(call?.[0]).toMatch(/\$12::boolean, 0::bigint, \$13::text\s*\)/);
    expect(call?.[1]).toHaveLength(13);
    expect(call?.[1]?.[12]).toBe('agi.chat.web.send.turn-1');
  });

  it('calls the admission function with its original twelve arguments when there is no parent', async () => {
    const db = fakeDb();
    await reserveManagedUsageRequest({ ...RESERVATION, db });

    const call = admissionCall(db);
    expect(call?.[0]).not.toContain('$13');
    expect(call?.[1]).toHaveLength(12);
  });

  it('withholds the parent key from a database that cannot count the parent at its spend', async () => {
    const db = fakeDb(false);
    await reserveManagedUsageRequest({
      ...RESERVATION,
      db,
      parentIdempotencyKey: 'agi.chat.web.send.turn-1',
    });

    const call = admissionCall(db);
    expect(call?.[0]).not.toContain('$13');
    expect(call?.[1]).toHaveLength(12);
  });
});

describe("a turn's spend so far", () => {
  const reservationOn = (db: DatabaseAdapter): ManagedUsageRequestReservation => ({
    db,
    userId: 'user_1',
    idempotencyKey: 'agi.chat.web.send.turn-1',
    requestHash: 'd'.repeat(64),
    leaseToken: 'lease-1',
    estimatedCostMicrousd: 10_000,
    estimatedCostCents: 1,
    provider: 'openai',
    model: 'fixture-model',
  });

  function callsNaming(db: DatabaseAdapter, name: string) {
    return vi.mocked(db.query).mock.calls.filter(([sql]) => sql.includes(name));
  }

  it('is recorded before the next step is admitted', async () => {
    const db = fakeDb();
    await reserveManagedUsageProviderStep({
      reservation: reservationOn(db),
      operationKey: 'provider:2',
      estimatedCostMicrousd: 10_000,
      planTier: 'premium',
      isFlagship: false,
      observedCostMicrousd: 4_321.2,
    });

    const record = callsNaming(db, 'record_managed_usage_observed_cost_microusd');
    expect(record).toHaveLength(1);
    expect(record[0]?.[1]?.[4]).toBe(4_322);
    const order = vi
      .mocked(db.query)
      .mock.calls.map(([sql]) =>
        sql.includes('record_managed_usage_observed_cost_microusd')
          ? 'record'
          : sql.includes('extend_managed_usage_request_provider_step_microusd')
            ? 'extend'
            : 'other',
      );
    expect(order.indexOf('record')).toBeLessThan(order.indexOf('extend'));
  });

  it('is not sent to a database that predates it', async () => {
    const db = fakeDb(false);
    await reserveManagedUsageProviderStep({
      reservation: reservationOn(db),
      operationKey: 'provider:2',
      estimatedCostMicrousd: 10_000,
      planTier: 'premium',
      isFlagship: false,
      observedCostMicrousd: 4_321,
    });

    expect(callsNaming(db, 'record_managed_usage_observed_cost_microusd')).toHaveLength(0);
    expect(callsNaming(db, 'extend_managed_usage_request_provider_step_microusd')).toHaveLength(1);
  });

  it('refuses the step when it cannot be written, rather than count a stale spend', async () => {
    const db = fakeDb();
    const query = vi.mocked(db.query);
    const answer = query.getMockImplementation();
    query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes('record_managed_usage_observed_cost_microusd')) {
        throw Object.assign(new Error('connection reset'), { code: '08006' });
      }
      return answer ? answer(sql, params) : [];
    });

    await expect(
      reserveManagedUsageProviderStep({
        reservation: reservationOn(db),
        operationKey: 'provider:2',
        estimatedCostMicrousd: 10_000,
        planTier: 'premium',
        isFlagship: false,
        observedCostMicrousd: 4_321,
      }),
    ).rejects.toMatchObject({ code: 'billing_unavailable', status: 503 });
    expect(callsNaming(db, 'extend_managed_usage_request_provider_step_microusd')).toHaveLength(0);
  });
});
