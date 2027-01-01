import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({}),
}));
const store = vi.hoisted(() => ({ getFlagDefinition: vi.fn() }));
vi.mock('@/lib/feature-flags/flag-store', () => store);
const keyValue = vi.hoisted(() => ({ getKeyValueStore: vi.fn() }));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: keyValue.getKeyValueStore,
}));

import { createMemoryKeyValueStore } from '@agiworkforce/key-value';

import { renewShownLevers } from '@/lib/feature-flags/platform-levers';

import { checkoutShownOpen } from '../checkout-shown';
import { checkoutChargesEnabled } from '../checkout-switch';

type KeyValueModule = typeof import('@/lib/server/key-value');
type NeonDbModule = typeof import('@/lib/server/neon-db');

function stored(variant: 'on' | 'off') {
  return { key: 'platform.checkout', killSwitch: false, defaultVariant: variant, archivedAt: null };
}

beforeEach(() => {
  store.getFlagDefinition.mockReset();
  store.getFlagDefinition.mockResolvedValue(null);
  keyValue.getKeyValueStore.mockReturnValue(createMemoryKeyValueStore());
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fixture');
});

afterEach(() => vi.unstubAllEnvs());

describe('checkoutChargesEnabled', () => {
  it('is closed until someone opens it, even when Stripe is configured', async () => {
    await expect(checkoutChargesEnabled()).resolves.toBe(false);
  });

  it('opens when the founder console turns checkout on', async () => {
    store.getFlagDefinition.mockResolvedValue(stored('on'));
    await expect(checkoutChargesEnabled()).resolves.toBe(true);
  });

  it('opens when the deployment says on and the console stored nothing', async () => {
    vi.stubEnv('STRIPE_CHECKOUT_ENABLED', 'true');
    await expect(checkoutChargesEnabled()).resolves.toBe(true);
  });

  it('closes when the founder console turns checkout off', async () => {
    store.getFlagDefinition.mockResolvedValue(stored('off'));
    await expect(checkoutChargesEnabled()).resolves.toBe(false);
  });

  it('stays closed when the deployment says off, whatever the console stored', async () => {
    vi.stubEnv('STRIPE_CHECKOUT_ENABLED', 'false');
    store.getFlagDefinition.mockResolvedValue(stored('on'));
    await expect(checkoutChargesEnabled()).resolves.toBe(false);
  });

  it('stays closed without a Stripe key', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    await expect(checkoutChargesEnabled()).resolves.toBe(false);
  });
});

describe('checkoutShownOpen', () => {
  it('asks the database once in low power, and every time outside it', async () => {
    store.getFlagDefinition.mockResolvedValue(stored('on'));
    vi.stubEnv('AGI_DB_LOW_POWER', '1');
    await expect(checkoutShownOpen()).resolves.toBe(true);
    await expect(checkoutShownOpen()).resolves.toBe(true);
    expect(store.getFlagDefinition).toHaveBeenCalledTimes(1);

    vi.stubEnv('AGI_DB_LOW_POWER', '0');
    await expect(checkoutShownOpen()).resolves.toBe(true);
    expect(store.getFlagDefinition).toHaveBeenCalledTimes(2);
  });

  it('never decides a charge from what it remembered', async () => {
    vi.stubEnv('AGI_DB_LOW_POWER', '1');
    store.getFlagDefinition.mockResolvedValue(stored('on'));
    await checkoutShownOpen();
    store.getFlagDefinition.mockResolvedValue(stored('off'));
    await expect(checkoutChargesEnabled()).resolves.toBe(false);
  });

  it('does not remember a value it could not read', async () => {
    vi.stubEnv('AGI_DB_LOW_POWER', '1');
    store.getFlagDefinition.mockRejectedValueOnce(new Error('database down'));
    await expect(checkoutShownOpen()).resolves.toBe(false);
    store.getFlagDefinition.mockResolvedValue(stored('on'));
    await expect(checkoutShownOpen()).resolves.toBe(true);
  });

  it('lets visits all hour pass without the database while checkout is closed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.stubEnv('AGI_DB_LOW_POWER', '1');
      await renewShownLevers();
      store.getFlagDefinition.mockClear();
      for (const minutes of [16, 20, 23]) {
        vi.setSystemTime(Date.now() + minutes * 60_000);
        await expect(checkoutShownOpen()).resolves.toBe(false);
      }
      expect(store.getFlagDefinition).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
