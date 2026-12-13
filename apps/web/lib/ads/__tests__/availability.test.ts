import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const store = vi.hoisted(() => ({
  definitions: [] as Array<Record<string, unknown>>,
  overrides: [] as Array<Record<string, unknown>>,
  failing: false,
}));

type FlagStoreModule = typeof import('@/lib/feature-flags/flag-store');
vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  getActiveFlagDefinitions: vi.fn(async () => {
    if (store.failing) throw new Error('flag store unreadable');
    return store.definitions;
  }),
  getSubjectOverrides: vi.fn(async () => store.overrides),
}));

import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import { adsFlagDefinition, ADS_FLAG_KEYS, type AdsFlagKey } from '../flags';
import { adsAvailabilityForSubject, adsSwitchesPresent } from '../availability';

const SUBJECT: FlagSubject = {
  userId: 'user_1',
  workspaceId: null,
  role: null,
  plan: 'free',
  region: 'us',
  country: 'US',
  surface: 'web',
  clientVersion: null,
};

function definition(key: AdsFlagKey, patch: Record<string, unknown> = {}) {
  return {
    ...adsFlagDefinition(key),
    version: 1,
    archivedAt: null,
    createdAt: '2026-12-08T00:00:00.000Z',
    updatedAt: '2026-12-08T00:00:00.000Z',
    ...patch,
  };
}

/** A definition that serves `on` to everyone, standing in for an operator's open switch. */
function open(key: AdsFlagKey, patch: Record<string, unknown> = {}) {
  return definition(key, { defaultVariant: 'on', ...patch });
}

beforeEach(() => {
  store.definitions = [];
  store.overrides = [];
  store.failing = false;
});

describe('adsSwitchesPresent (stage one, no identity needed)', () => {
  it('is closed with an empty flag store', async () => {
    expect(await adsSwitchesPresent()).toBe(false);
  });

  it('is closed with the other ads switches but no master', async () => {
    store.definitions = [open(ADS_FLAG_KEYS.surface), open(ADS_FLAG_KEYS.region)];

    expect(await adsSwitchesPresent()).toBe(false);
  });

  it('is closed when the master is killed', async () => {
    store.definitions = [open(ADS_FLAG_KEYS.serving, { killSwitch: true })];

    expect(await adsSwitchesPresent()).toBe(false);
  });

  it('is closed when the flag store cannot be read', async () => {
    store.failing = true;

    expect(await adsSwitchesPresent()).toBe(false);
  });

  it('is present for a master that exists and is not killed, even while it is off', async () => {
    store.definitions = [definition(ADS_FLAG_KEYS.serving)];

    expect(await adsSwitchesPresent()).toBe(true);
  });
});

describe('adsAvailabilityForSubject (stage two)', () => {
  const allOpen = () => [
    open(ADS_FLAG_KEYS.serving),
    open(ADS_FLAG_KEYS.surface),
    open(ADS_FLAG_KEYS.region),
    open(ADS_FLAG_KEYS.providerHouse),
  ];

  it('is off for a master that exists but serves off', async () => {
    store.definitions = [definition(ADS_FLAG_KEYS.serving)];

    expect(await adsAvailabilityForSubject(SUBJECT)).toEqual({ on: false, providerHouseOn: false });
  });

  it('is on only when the master, the surface and the region switches are all on', async () => {
    store.definitions = allOpen();
    expect(await adsAvailabilityForSubject(SUBJECT)).toEqual({ on: true, providerHouseOn: true });

    store.definitions = allOpen().filter((entry) => entry.key !== ADS_FLAG_KEYS.region);
    expect((await adsAvailabilityForSubject(SUBJECT)).on).toBe(false);

    store.definitions = allOpen().filter((entry) => entry.key !== ADS_FLAG_KEYS.surface);
    expect((await adsAvailabilityForSubject(SUBJECT)).on).toBe(false);
  });

  it('keeps the provider switch apart from availability', async () => {
    store.definitions = allOpen().filter((entry) => entry.key !== ADS_FLAG_KEYS.providerHouse);

    expect(await adsAvailabilityForSubject(SUBJECT)).toEqual({ on: true, providerHouseOn: false });
  });

  it('is off for a surface the code does not allow, whatever the switches say', async () => {
    store.definitions = allOpen();

    for (const surface of ['chrome', 'mobile', 'cli', 'vscode', 'api', 'unknown', null]) {
      expect((await adsAvailabilityForSubject({ ...SUBJECT, surface })).on, String(surface)).toBe(
        false,
      );
    }
    expect((await adsAvailabilityForSubject({ ...SUBJECT, surface: 'desktop' })).on).toBe(true);
  });

  it('follows the master switch plan targeting', async () => {
    store.definitions = [
      ...allOpen().filter((entry) => entry.key !== ADS_FLAG_KEYS.serving),
      definition(ADS_FLAG_KEYS.serving, {
        rules: [{ id: 'plans', conditions: { plans: ['free'] }, variant: 'on', bucketBy: 'user' }],
      }),
    ];

    expect((await adsAvailabilityForSubject(SUBJECT)).on).toBe(true);
    expect((await adsAvailabilityForSubject({ ...SUBJECT, plan: 'premium' })).on).toBe(false);
    expect((await adsAvailabilityForSubject({ ...SUBJECT, plan: null })).on).toBe(false);
  });

  it('closes a region switch for a request that names no country', async () => {
    store.definitions = [
      ...allOpen().filter((entry) => entry.key !== ADS_FLAG_KEYS.region),
      definition(ADS_FLAG_KEYS.region, {
        rules: [{ id: 'us', conditions: { countries: ['US'] }, variant: 'on', bucketBy: 'user' }],
      }),
    ];

    expect((await adsAvailabilityForSubject(SUBJECT)).on).toBe(true);
    expect((await adsAvailabilityForSubject({ ...SUBJECT, country: null })).on).toBe(false);
    expect((await adsAvailabilityForSubject({ ...SUBJECT, country: 'DE' })).on).toBe(false);
  });

  it('is off when the store cannot be read', async () => {
    store.definitions = allOpen();
    store.failing = true;

    expect(await adsAvailabilityForSubject(SUBJECT)).toEqual({ on: false, providerHouseOn: false });
  });
});
