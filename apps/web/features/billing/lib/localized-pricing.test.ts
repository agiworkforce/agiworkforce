import { afterEach, describe, expect, it, vi } from 'vitest';

import type { LocalizedPricingCatalog } from './localized-pricing';

const catalog = (checkoutOpen?: boolean) =>
  ({
    country: 'US',
    requestedCurrency: 'usd',
    plans: { premium: {}, max: {}, ultra: {}, team: {} },
    ...(checkoutOpen === undefined ? {} : { checkoutOpen }),
  }) satisfies LocalizedPricingCatalog;

// Each case loads the module again, because the build's word is read once.
vi.setConfig({ testTimeout: 30_000 });

async function state(setting: string | undefined, pricing: LocalizedPricingCatalog | null) {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_CHECKOUT_ENABLED', setting);
  return (await import('./localized-pricing')).checkoutState(pricing);
}

afterEach(() => vi.unstubAllEnvs());

describe('the checkout state the pages show', () => {
  it.each([undefined, '', 'true', '1'])(
    'follows the server when the build says %j',
    async (setting) => {
      await expect(state(setting, catalog(true))).resolves.toBe('open');
      await expect(state(setting, catalog(false))).resolves.toBe('closed');
    },
  );

  it.each(['false', ' FALSE ', '0', 'off', 'no'])(
    'stays closed when the build says %j, whatever the server says',
    async (setting) => {
      await expect(state(setting, catalog(true))).resolves.toBe('closed');
      await expect(state(setting, null)).resolves.toBe('closed');
    },
  );

  it('knows nothing before the server answers, and takes an answer that does not say as closed', async () => {
    await expect(state(undefined, null)).resolves.toBe('unknown');
    await expect(state(undefined, catalog())).resolves.toBe('closed');
  });
});
