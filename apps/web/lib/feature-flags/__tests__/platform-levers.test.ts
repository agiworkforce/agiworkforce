import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
const store = vi.hoisted(() => ({ getFlagDefinition: vi.fn() }));
vi.mock('../flag-store', () => store);
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({}),
}));

import {
  CHECKOUT_LEVER,
  PLATFORM_LEVERS,
  SOFT_DELETED_PURGE_LEVER,
  platformLever,
  readPlatformLever,
  resolveLever,
  type StoredLever,
} from '../platform-levers';

type NeonDbModule = typeof import('@/lib/server/neon-db');

function lever(key: string) {
  const found = platformLever(key);
  if (!found) throw new Error(`missing ${key}`);
  return found;
}

describe('resolveLever precedence', () => {
  const purge = lever(SOFT_DELETED_PURGE_LEVER);
  const checkout = lever(CHECKOUT_LEVER);

  const cases: Array<[string, typeof purge, string | undefined, StoredLever, string, boolean]> = [
    ['env off pins the purge off even when the store says on', purge, 'false', 'on', 'off', true],
    ['env off pins checkout off even when the store says on', checkout, '0', 'on', 'off', true],
    ['the stored value decides when env is unset', purge, undefined, 'on', 'on', false],
    ['the stored value can switch off what env turned on', purge, 'true', 'off', 'off', false],
    ['env is the bootstrap when nothing is stored', purge, 'true', 'absent', 'on', false],
    ['the lever default applies with neither', purge, undefined, 'absent', 'off', false],
    ['checkout stays closed when nobody set it', checkout, undefined, 'absent', 'off', false],
    ['checkout stays closed when the setting is empty', checkout, '', 'absent', 'off', false],
    ['the environment can open checkout', checkout, 'true', 'absent', 'on', false],
    ['the console can open checkout', checkout, undefined, 'on', 'on', false],
    ['an unreadable store keeps the purge off', purge, 'true', 'unavailable', 'off', false],
    ['an unreadable store closes checkout', checkout, 'true', 'unavailable', 'off', false],
    ['a purge value other than true is not an on', purge, '1', 'absent', 'off', false],
  ];

  for (const [name, subject, env, stored, effective, pinned] of cases) {
    it(name, () => {
      const result = resolveLever(subject, env, stored);
      expect(result.effective).toBe(effective);
      expect(result.pinnedByEnv).toBe(pinned);
    });
  }

  it('gives every lever that can do harm a typed phrase or none at all, never an empty one', () => {
    for (const entry of PLATFORM_LEVERS) {
      for (const phrase of Object.values(entry.typedPhrase)) {
        expect(phrase?.trim().length).toBeGreaterThan(0);
      }
    }
    expect(purge.typedPhrase.on).toBeTruthy();
  });
});

describe('readPlatformLever', () => {
  it('takes the safe side when the store throws', async () => {
    vi.stubEnv('SOFT_DELETED_RESOURCE_PURGE_ENABLED', 'true');
    store.getFlagDefinition.mockRejectedValueOnce(new Error('connection refused'));
    const result = await readPlatformLever(SOFT_DELETED_PURGE_LEVER);
    expect(result).toMatchObject({ effective: 'off', source: 'store_unavailable' });
    vi.unstubAllEnvs();
  });

  it('answers from the setting alone when it holds the lever off, so nobody wakes the database', async () => {
    vi.stubEnv('STRIPE_CHECKOUT_ENABLED', 'false');
    store.getFlagDefinition.mockClear();
    const result = await readPlatformLever(CHECKOUT_LEVER);
    expect(result).toEqual({ effective: 'off', pinnedByEnv: true, source: 'env_pin' });
    expect(store.getFlagDefinition).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it('reads a killed definition as off', async () => {
    store.getFlagDefinition.mockResolvedValueOnce({
      key: CHECKOUT_LEVER,
      killSwitch: true,
      defaultVariant: 'on',
      archivedAt: null,
    });
    const result = await readPlatformLever(CHECKOUT_LEVER);
    expect(result).toMatchObject({ effective: 'off', source: 'runtime' });
  });
});
