import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

type PromotionModule = typeof import('@/lib/services/usage-limit-promotion-service');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<PromotionModule>()),
  resolvePromotionalCaps: vi.fn(async ({ caps }: { caps: unknown }) => caps),
}));

import { reserveManagedUsageRequest } from '@/lib/services/managed-usage-request-service';

function fakeDb(): DatabaseAdapter {
  return {
    query: vi.fn().mockResolvedValue([
      {
        reservation_decision: 'acquired',
        request_status: 'reserved',
        lease_token: 'lease-1',
        estimated_cost_microusd: 10_000,
        is_overage: false,
      },
    ]),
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
  planTier: 'pro',
  isFlagship: false,
};

function admissionCall(db: DatabaseAdapter) {
  return vi
    .mocked(db.query)
    .mock.calls.find(([sql]) => sql.includes('reserve_managed_usage_request_with_limits_microusd'));
}

describe('a request admitted inside another in-flight request', () => {
  it("passes the parent's key so the parent's own hold is left out of the rolling windows", async () => {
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
});
