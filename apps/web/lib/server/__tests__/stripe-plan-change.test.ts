import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/server/localized-pricing-service');
type ScanModule1 = typeof import('@/lib/price-tier-mapping');

const pricing = vi.hoisted(() => ({
  getPriceSelectionForCurrency: vi.fn(),
  resolvePlanTier: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/localized-pricing-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getPriceSelectionForCurrency: pricing.getPriceSelectionForCurrency,
}));
vi.mock('@/lib/price-tier-mapping', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  resolvePlanTier: pricing.resolvePlanTier,
}));

import type Stripe from 'stripe';
import type { ManagedStripeSubscription } from '../stripe-upgrade-subscription';
import {
  assertUpgradeBillingInterval,
  checkoutBillingIntervalFromStripePrice,
  classifyPlanChange,
  currentSeatsFromStripeItem,
  isUpgrade,
  readPlanChangeState,
  scheduleDowngrade,
} from '../stripe-plan-change';

describe('Stripe billing cadence', () => {
  it('maps only one-month and one-year prices to self-serve cadences', () => {
    expect(
      checkoutBillingIntervalFromStripePrice({ interval: 'month', interval_count: 1 } as never),
    ).toBe('monthly');
    expect(
      checkoutBillingIntervalFromStripePrice({ interval: 'year', interval_count: 1 } as never),
    ).toBe('yearly');
    expect(
      checkoutBillingIntervalFromStripePrice({ interval: 'month', interval_count: 3 } as never),
    ).toBeNull();
    expect(checkoutBillingIntervalFromStripePrice(null)).toBeNull();
  });

  it('refuses a monthly-to-yearly switch on the prorated upgrade path', () => {
    expect(() =>
      assertUpgradeBillingInterval(
        { interval: 'month', interval_count: 1 } as never,
        'yearly',
        'team',
      ),
    ).toThrow(/keep your current monthly billing cadence/i);
    expect(() =>
      assertUpgradeBillingInterval(
        { interval: 'year', interval_count: 1 } as never,
        'monthly',
        'team',
      ),
    ).toThrow(/keep your current yearly billing cadence/i);
  });

  it('moves a yearly subscriber onto the monthly price of a plan sold monthly only', () => {
    expect(() =>
      assertUpgradeBillingInterval(
        { interval: 'year', interval_count: 1 } as never,
        'monthly',
        'max',
      ),
    ).not.toThrow();
    expect(() =>
      assertUpgradeBillingInterval(
        { interval: 'year', interval_count: 1 } as never,
        'monthly',
        'ultra',
      ),
    ).not.toThrow();
  });
});

const YEARLY_PREMIUM = {
  id: 'price_premium_yearly',
  unit_amount: 20_000,
  currency: 'usd',
  recurring: { interval: 'year', interval_count: 1 },
};
const MONTHLY_PREMIUM = {
  id: 'price_premium_monthly',
  unit_amount: 2_000,
  currency: 'usd',
  recurring: { interval: 'month', interval_count: 1 },
};
const MONTHLY_MAX = {
  id: 'price_max_monthly',
  unit_amount: 10_000,
  currency: 'usd',
  recurring: { interval: 'month', interval_count: 1 },
};
const MONTHLY_AMOUNTS: Record<string, number> = { premium: 2_000, max: 10_000 };

function managedOn(
  price: typeof YEARLY_PREMIUM,
  schedule: string | null = null,
): ManagedStripeSubscription {
  return {
    row: { plan_tier: 'premium' },
    customerId: 'cus_yearly',
    subscriptionId: 'sub_yearly',
    subscription: {
      id: 'sub_yearly',
      status: 'active',
      metadata: {},
      schedule,
      cancel_at: null,
      cancel_at_period_end: false,
      trial_start: null,
      trial_end: null,
      items: { data: [{ price, quantity: 1, current_period_end: 1_800_000_000 }] },
    },
  } as unknown as ManagedStripeSubscription;
}

describe('a yearly Premium subscription after individual plans became monthly only', () => {
  beforeEach(() => {
    pricing.resolvePlanTier.mockReset().mockReturnValue('premium');
    pricing.getPriceSelectionForCurrency
      .mockReset()
      .mockImplementation(async (plan: string, interval: string) =>
        interval === 'monthly'
          ? {
              priceId: `price_${plan}_monthly`,
              currency: 'usd',
              amountMinor: MONTHLY_AMOUNTS[plan],
            }
          : null,
      );
  });

  it('keeps renewing yearly and offers only monthly prices to move to', async () => {
    const state = await readPlanChangeState({} as Stripe, managedOn(YEARLY_PREMIUM));

    expect(state.price).toEqual({ amountCents: 20_000, currency: 'usd', interval: 'yearly' });
    expect(state.scheduledChange).toBeNull();
    expect(state.downgradeTargets).toEqual([]);
    expect(state.cadenceSwitch).toEqual({
      plan: 'premium',
      price: { amountCents: 2_000, currency: 'usd', interval: 'monthly' },
    });
    expect(pricing.getPriceSelectionForCurrency).not.toHaveBeenCalledWith(
      expect.anything(),
      'yearly',
      expect.anything(),
    );
  });

  it('offers no cadence switch to a subscription already billed monthly', async () => {
    const state = await readPlanChangeState({} as Stripe, managedOn(MONTHLY_PREMIUM));

    expect(state.cadenceSwitch).toBeNull();
  });

  it('schedules the switch to monthly Premium for the end of the yearly term', async () => {
    const phase = {
      start_date: 1_760_000_000,
      end_date: 1_800_000_000,
      items: [{ price: 'price_premium_yearly', quantity: 1 }],
      discounts: [],
      trial_end: null,
    };
    const stripe = {
      subscriptionSchedules: {
        create: vi.fn(async () => ({
          id: 'sub_sched_1',
          current_phase: { start_date: phase.start_date, end_date: phase.end_date },
          phases: [phase],
        })),
        update: vi.fn(async () => ({})),
      },
    };

    await scheduleDowngrade(
      stripe as unknown as Stripe,
      managedOn(YEARLY_PREMIUM),
      'premium',
      'key-1',
    );

    expect(stripe.subscriptionSchedules.update).toHaveBeenCalledWith(
      'sub_sched_1',
      expect.objectContaining({
        end_behavior: 'release',
        phases: [
          expect.objectContaining({ end_date: phase.end_date }),
          expect.objectContaining({
            items: [{ price: 'price_premium_monthly', quantity: 1 }],
            duration: { interval: 'month', interval_count: 1 },
            metadata: { plan_tier: 'premium' },
          }),
        ],
      }),
      { idempotencyKey: 'key-1:phases' },
    );
  });

  it('refuses the same switch for a subscription already billed monthly', async () => {
    // Premium is the smallest paid plan, so there is nothing to switch down to.
    await expect(
      scheduleDowngrade({} as Stripe, managedOn(MONTHLY_PREMIUM), 'premium', 'key-2'),
    ).rejects.toThrow(/already the smallest paid plan/i);

    pricing.resolvePlanTier.mockReturnValue('max');
    await expect(
      scheduleDowngrade({} as Stripe, managedOn(MONTHLY_MAX), 'max', 'key-3'),
    ).rejects.toThrow(/not a smaller plan/i);
  });

  it('keeps a yearly subscription that is set to end from switching', async () => {
    const ending = managedOn(YEARLY_PREMIUM);
    ending.subscription.cancel_at_period_end = true;

    await expect(scheduleDowngrade({} as Stripe, ending, 'premium', 'key-4')).rejects.toThrow(
      /Resume it first/,
    );
  });

  it('reads a scheduled switch to monthly on the same plan as a plan change', async () => {
    const stripe = {
      subscriptionSchedules: {
        retrieve: vi.fn(async () => ({
          status: 'active',
          current_phase: { start_date: 1_760_000_000, end_date: 1_800_000_000 },
          phases: [
            {
              start_date: 1_760_000_000,
              items: [{ price: YEARLY_PREMIUM, quantity: 1 }],
              metadata: {},
            },
            {
              start_date: 1_800_000_000,
              items: [{ price: MONTHLY_PREMIUM, quantity: 1 }],
              metadata: { plan_tier: 'premium' },
            },
          ],
        })),
      },
    };

    const state = await readPlanChangeState(
      stripe as unknown as Stripe,
      managedOn(YEARLY_PREMIUM, 'sub_sched_1'),
    );

    expect(state.scheduledChange).toEqual({
      plan: 'premium',
      effectiveAt: new Date(1_800_000_000 * 1000).toISOString(),
      price: { amountCents: 2_000, currency: 'usd', interval: 'monthly' },
    });
  });
});

describe('classifyPlanChange', () => {
  it('allows a strictly higher tier as a tier upgrade', () => {
    expect(
      classifyPlanChange({
        currentTier: 'premium',
        targetPlan: 'max',
        requestedSeats: 1,
        currentSeats: 1,
      }),
    ).toEqual({ allowed: true, kind: 'tier_upgrade' });
  });

  it('allows more seats on the same per-seat tier', () => {
    expect(
      classifyPlanChange({
        currentTier: 'team',
        targetPlan: 'team',
        requestedSeats: 10,
        currentSeats: 5,
      }),
    ).toEqual({ allowed: true, kind: 'seat_increase' });
  });

  it('refuses a seat reduction rather than issuing an unscoped credit', () => {
    const decision = classifyPlanChange({
      currentTier: 'team',
      targetPlan: 'team',
      requestedSeats: 3,
      currentSeats: 10,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.allowed === false && decision.reason).toMatch(/Settings, Workspace/);
  });

  it('refuses a no-op seat change', () => {
    const decision = classifyPlanChange({
      currentTier: 'team',
      targetPlan: 'team',
      requestedSeats: 7,
      currentSeats: 7,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.allowed === false && decision.reason).toMatch(/already has 7 seats/i);
  });

  it('refuses a same-tier "change" on a per-account plan', () => {
    const decision = classifyPlanChange({
      currentTier: 'premium',
      targetPlan: 'premium',
      requestedSeats: 1,
      currentSeats: 1,
    });
    expect(decision.allowed).toBe(false);
  });

  it.each(['premium', 'max', 'ultra'])(
    'names the ways a personal %s plan can move to Team, not a control that does not exist',
    (currentTier) => {
      const decision = classifyPlanChange({
        currentTier,
        targetPlan: 'team',
        requestedSeats: 5,
        currentSeats: 1,
      });
      expect(decision.allowed === false && decision.reason).toMatch(
        /contact sales to move, or buy team on the pricing page after your current plan ends/i,
      );
    },
  );

  it('refuses a downgrade', () => {
    expect(
      classifyPlanChange({
        currentTier: 'ultra',
        targetPlan: 'premium',
        requestedSeats: 1,
        currentSeats: 1,
      }).allowed,
    ).toBe(false);
    expect(
      classifyPlanChange({
        currentTier: 'team',
        targetPlan: 'premium',
        requestedSeats: 1,
        currentSeats: 4,
      }).allowed,
    ).toBe(false);
  });

  it('keeps the tier order both upgrade routes share', () => {
    expect(isUpgrade('premium', 'team')).toBe(true);
    expect(isUpgrade('team', 'max')).toBe(true);
    expect(isUpgrade('max', 'team')).toBe(false);
    expect(isUpgrade('free', 'premium')).toBe(true);
    // A row that still names the removed Basic plan upgrades like a Free one.
    expect(isUpgrade('basic', 'premium')).toBe(true);
    expect(isUpgrade('basic', 'free')).toBe(false);
    expect(isUpgrade('free', 'basic')).toBe(false);
  });
});

describe('per-seat organization plans are fenced off the individual upgrade path', () => {
  it('refuses leaving a Team org for a personal plan, even though max ranks higher', () => {
    expect(isUpgrade('team', 'max')).toBe(true);

    const decision = classifyPlanChange({
      currentTier: 'team',
      targetPlan: 'max',
      requestedSeats: 1,
      currentSeats: 25,
    });

    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.reason).toMatch(/billing management/i);
    }
  });

  it('refuses leaving a Team org for the top individual plan', () => {
    const decision = classifyPlanChange({
      currentTier: 'team',
      targetPlan: 'ultra',
      requestedSeats: 1,
      currentSeats: 10,
    });
    expect(decision.allowed).toBe(false);
  });

  it('refuses entering Team from a personal plan, which would have no organization', () => {
    expect(isUpgrade('premium', 'team')).toBe(true);

    const decision = classifyPlanChange({
      currentTier: 'premium',
      targetPlan: 'team',
      requestedSeats: 25,
      currentSeats: 1,
    });

    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.reason).toMatch(/team starts as a new plan/i);
    }
  });

  it('still allows adding seats within Team', () => {
    const decision = classifyPlanChange({
      currentTier: 'team',
      targetPlan: 'team',
      requestedSeats: 30,
      currentSeats: 25,
    });
    expect(decision).toEqual({ allowed: true, kind: 'seat_increase' });
  });

  it('still allows ordinary individual upgrades', () => {
    expect(
      classifyPlanChange({
        currentTier: 'premium',
        targetPlan: 'max',
        requestedSeats: 1,
        currentSeats: 1,
      }),
    ).toEqual({ allowed: true, kind: 'tier_upgrade' });
  });
});

describe('currentSeatsFromStripeItem', () => {
  it('reads an integer quantity', () => {
    expect(currentSeatsFromStripeItem(9)).toBe(9);
  });

  it('falls back to 1 for missing or nonsensical quantities', () => {
    expect(currentSeatsFromStripeItem(null)).toBe(1);
    expect(currentSeatsFromStripeItem(undefined)).toBe(1);
    expect(currentSeatsFromStripeItem(0)).toBe(1);
    expect(currentSeatsFromStripeItem(-4)).toBe(1);
    expect(currentSeatsFromStripeItem(2.5)).toBe(1);
  });
});
