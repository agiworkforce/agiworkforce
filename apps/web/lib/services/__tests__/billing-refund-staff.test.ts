import { beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');

/**
 * A Finance refund reserves its amount against the daily total before it runs. If
 * the refund throws after Stripe already made it (the decision's commit failed),
 * the money moved, so the reservation stays counted; it is given back only when
 * no refund exists at Stripe.
 */

const mocks = vi.hoisted(() => ({
  checkLimit: vi.fn(),
  releaseLimit: vi.fn(),
}));

type StaffLimitsModule = typeof import('@/lib/server/staff-limits');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({}),
}));
vi.mock('@/lib/server/staff-limits', async (importOriginal) => ({
  ...(await importOriginal<StaffLimitsModule>()),
  checkLimit: mocks.checkLimit,
  releaseLimit: mocks.releaseLimit,
}));

const { refundWithinLimit } = await import('../billing-refund-staff');

const FINANCE = {
  userId: 'staff_finance',
  staff: { kind: 'staff' as const, role: 'finance' as const, email: 'finance@example.test' },
} as never;
const EXPOSURE = { currency: 'usd', minorUnits: 2_500, targetUserId: 'user_customer' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.checkLimit.mockResolvedValue({ limited: true, reserved: 25_000_000 });
});

describe('refundWithinLimit', () => {
  it('keeps the reservation when the refund threw after Stripe made it', async () => {
    await expect(
      refundWithinLimit(
        FINANCE,
        EXPOSURE,
        async () => {
          throw new Error('commit failed after refunds.create');
        },
        { refundExists: async () => true },
      ),
    ).rejects.toThrow('commit failed');
    expect(mocks.releaseLimit).not.toHaveBeenCalled();
  });

  it('gives the reservation back when no refund exists at Stripe', async () => {
    await expect(
      refundWithinLimit(
        FINANCE,
        EXPOSURE,
        async () => {
          throw new Error('Stripe refused');
        },
        { refundExists: async () => false },
      ),
    ).rejects.toThrow('Stripe refused');
    expect(mocks.releaseLimit).toHaveBeenCalledTimes(1);
  });

  it('keeps the reservation when Stripe cannot be asked, rather than undercount', async () => {
    await expect(
      refundWithinLimit(
        FINANCE,
        EXPOSURE,
        async () => {
          throw new Error('commit failed');
        },
        {
          refundExists: async () => {
            throw new Error('stripe unreachable');
          },
        },
      ),
    ).rejects.toThrow('commit failed');
    expect(mocks.releaseLimit).not.toHaveBeenCalled();
  });
});
