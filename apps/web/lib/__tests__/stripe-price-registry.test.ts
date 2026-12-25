import { afterEach, describe, expect, it, vi } from 'vitest';

import { catalogStripePrice, retiredStripePrice } from '@/test/stripe-catalog-prices';
import {
  catalogCheckoutPrice,
  currentStripePriceRegistry,
  installStripePriceRegistrySnapshot,
  loadStripePriceRegistry,
  registeredStripePriceForId,
  type StripePriceLike,
  type StripePriceLister,
} from '../stripe-price-registry';

function lister(active: StripePriceLike[], inactive: StripePriceLike[] = []) {
  const list = vi.fn((params: { active: boolean; expand?: string[] }) =>
    (async function* () {
      yield* params.active ? active : inactive;
    })(),
  );
  return { stripe: { prices: { list } } satisfies StripePriceLister, list };
}

describe('Stripe price registry', () => {
  afterEach(() => installStripePriceRegistrySnapshot(null));

  it('reads active and archived prices on a cold instance, expanding currency options', async () => {
    const { stripe, list } = lister(
      [catalogStripePrice('agi_premium_monthly', 'price_fixture_premium20')],
      [retiredStripePrice('price_fixture_premium_old', 'premium', 'monthly')],
    );

    await loadStripePriceRegistry(stripe);

    expect(list).toHaveBeenCalledWith({
      limit: 100,
      active: true,
      expand: ['data.currency_options'],
    });
    expect(list).toHaveBeenCalledWith({ limit: 100, active: false });
    expect(catalogCheckoutPrice('premium', 'monthly')?.priceId).toBe('price_fixture_premium20');
    expect(registeredStripePriceForId('price_fixture_premium_old')).toMatchObject({
      plan: 'premium',
      current: false,
    });
  });

  it('serves the snapshot for ten minutes without asking Stripe again', async () => {
    const { stripe, list } = lister([catalogStripePrice('agi_max_monthly', 'price_fixture_max')]);

    await loadStripePriceRegistry(stripe, { now: 1_000 });
    await loadStripePriceRegistry(stripe, { now: 1_000 + 9 * 60_000 });
    expect(list).toHaveBeenCalledTimes(2);

    await loadStripePriceRegistry(stripe, { now: 1_000 + 11 * 60_000 });
    expect(list).toHaveBeenCalledTimes(4);
  });

  it('keeps the previous snapshot when Stripe cannot be read, and has none on a cold failure', async () => {
    const failing: StripePriceLister = {
      prices: {
        list: () =>
          (async function* (): AsyncGenerator<StripePriceLike> {
            yield* [];
            throw new Error('stripe unreachable');
          })(),
      },
    };

    await expect(loadStripePriceRegistry(failing)).resolves.toBeNull();

    const { stripe } = lister([catalogStripePrice('agi_max_monthly', 'price_fixture_max')]);
    await loadStripePriceRegistry(stripe, { now: 1_000 });
    await loadStripePriceRegistry(failing, { force: true, now: 2_000 });

    expect(currentStripePriceRegistry()?.byId.has('price_fixture_max')).toBe(true);
  });

  it('reads Stripe once for concurrent callers', async () => {
    const { stripe, list } = lister([catalogStripePrice('agi_max_monthly', 'price_fixture_max')]);

    await Promise.all([loadStripePriceRegistry(stripe), loadStripePriceRegistry(stripe)]);

    expect(list).toHaveBeenCalledTimes(2);
  });

  it('does nothing without a Stripe client', async () => {
    await expect(loadStripePriceRegistry(null)).resolves.toBeNull();
  });
});
