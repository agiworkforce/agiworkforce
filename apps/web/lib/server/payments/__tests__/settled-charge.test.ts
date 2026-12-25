import { describe, expect, it, vi } from 'vitest';
import type Stripe from 'stripe';

vi.mock('server-only', () => ({}));

import { customerHasSettledCharge } from '@/lib/server/payments/stripe-provider';

const BEFORE = new Date('2027-01-08T00:00:00.000Z');
const paid = { status: 'succeeded', amount: 2_000, amount_refunded: 0, disputed: false };

function answer(...pages: Array<Array<Record<string, unknown>>>) {
  const list = vi.fn(async (_params: Record<string, unknown>) => {
    const data = pages.shift() ?? [];
    return {
      data: data.map((charge, index) => ({ id: `ch_${index}`, ...charge })),
      has_more: pages.length > 0,
    };
  });
  return {
    list,
    ask: () =>
      customerHasSettledCharge({ charges: { list } } as unknown as Stripe, 'cus_1', BEFORE),
  };
}

describe('a card payment that has settled', () => {
  it('asks Stripe only for charges from before the week began', async () => {
    const { list, ask } = answer([paid]);
    await expect(ask()).resolves.toBe(true);
    expect(list.mock.calls[0]?.[0]).toMatchObject({
      customer: 'cus_1',
      created: { lt: BEFORE.getTime() / 1000 },
    });
  });

  it.each([
    ['failed', { ...paid, status: 'failed' }],
    ['refunded in full', { ...paid, amount_refunded: 2_000 }],
    ['disputed', { ...paid, disputed: true }],
    ['for nothing', { ...paid, amount: 0 }],
  ])('is not one that was %s', async (_label, charge) => {
    await expect(answer([charge]).ask()).resolves.toBe(false);
  });

  it('may be behind others that prove nothing', async () => {
    const { ask, list } = answer(
      [{ ...paid, disputed: true }],
      [{ ...paid, amount_refunded: 500 }],
    );
    await expect(ask()).resolves.toBe(true);
    expect(list).toHaveBeenCalledTimes(2);
  });
});
