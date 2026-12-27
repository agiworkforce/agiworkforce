import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as LoggerModule from '@/lib/logger';

type StripeClientModule = typeof import('@/lib/server/stripe-client');

const stripe = vi.hoisted(() => ({
  customers: { retrieve: vi.fn(), update: vi.fn() },
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<typeof LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/stripe-client', async (importOriginal) => ({
  ...(await importOriginal<StripeClientModule>()),
  getStripeClientOrNull: () => stripe,
}));

import { logger } from '@/lib/logger';
import { moveBillingEmail } from '../billing-account-email';

const change = { userId: 'user_1', previousEmail: 'old@example.com', nextEmail: 'new@example.com' };
const db = { query: vi.fn() };
const move = (over: Partial<typeof change> = {}) =>
  moveBillingEmail(db as never, { ...change, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  db.query.mockResolvedValue([{ customer: 'cus_1' }]);
  stripe.customers.retrieve.mockResolvedValue({ id: 'cus_1', email: 'Old@example.com' });
  stripe.customers.update.mockResolvedValue({});
});

describe('moveBillingEmail', () => {
  it('gives the Stripe customer the new account address, once', async () => {
    await move();

    expect(stripe.customers.update).toHaveBeenCalledExactlyOnceWith('cus_1', {
      email: 'new@example.com',
    });
  });

  it('keeps an address that was chosen for billing', async () => {
    stripe.customers.retrieve.mockResolvedValue({ id: 'cus_1', email: 'accounts@company.example' });

    await move();

    expect(stripe.customers.update).not.toHaveBeenCalled();
  });

  it('asks Stripe nothing for a person who never paid', async () => {
    db.query.mockResolvedValue([{ customer: null }]);

    await move();

    expect(stripe.customers.retrieve).not.toHaveBeenCalled();
  });

  it('never fails the email change when Stripe does', async () => {
    stripe.customers.retrieve.mockRejectedValue(new Error('Stripe is down'));

    await expect(move()).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledOnce();
  });
});
