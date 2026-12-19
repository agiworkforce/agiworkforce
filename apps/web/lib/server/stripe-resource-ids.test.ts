import { describe, expect, it, vi } from 'vitest';

import {
  isStripeCustomerId,
  isStripeSubscriptionId,
  stripeCustomerIsGone,
} from './stripe-resource-ids';

describe('Stripe resource IDs', () => {
  it('recognizes live Stripe subscription IDs and rejects seeded placeholders', () => {
    expect(isStripeSubscriptionId('sub_1AbCdEfGhIjKlMn')).toBe(true);
    expect(isStripeSubscriptionId('TEST_TEMP_CLAUDE')).toBe(false);
    expect(isStripeSubscriptionId(null)).toBe(false);
  });

  it('recognizes live Stripe customer IDs and rejects seeded placeholders', () => {
    expect(isStripeCustomerId('cus_AbCdEfGhIjKlMn')).toBe(true);
    expect(isStripeCustomerId('TEST_CUSTOMER')).toBe(false);
    expect(isStripeCustomerId(undefined)).toBe(false);
  });
});

describe('stripeCustomerIsGone', () => {
  const missing = Object.assign(new Error("No such customer: 'cus_dead'"), {
    code: 'resource_missing',
  });

  it('answers gone for a deleted customer, which Stripe still returns as an object', async () => {
    const retrieve = vi.fn(async () => ({ id: 'cus_dead', deleted: true }));
    await expect(stripeCustomerIsGone({ retrieve }, 'cus_dead')).resolves.toBe(true);
    expect(retrieve).toHaveBeenCalledWith('cus_dead');
  });

  it('answers gone for an id this Stripe account does not have', async () => {
    await expect(
      stripeCustomerIsGone({ retrieve: async () => Promise.reject(missing) }, 'cus_dead'),
    ).resolves.toBe(true);
  });

  it('keeps a live customer', async () => {
    await expect(
      stripeCustomerIsGone({ retrieve: async () => ({ id: 'cus_live' }) }, 'cus_live'),
    ).resolves.toBe(false);
  });

  it('throws an outage instead of guessing', async () => {
    await expect(
      stripeCustomerIsGone({ retrieve: async () => Promise.reject(new Error('timeout')) }, 'cus_x'),
    ).rejects.toThrow('timeout');
  });
});
