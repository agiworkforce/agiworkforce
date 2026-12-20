import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { MANAGED_CLOUD_SETTINGS_PREFERENCES_PATH } from '@agiworkforce/cloud-contracts';
import { fetchStoredPreferenceNamespace } from '@/app/settings/_lib/preferences-client';
import { cleanupAllStores } from './authentication-store';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

function settingsFor(preferredName: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ settings: { general: { preferredName } }, version: 'v1' }),
  };
}

beforeEach(() => {
  fetchMock.mockReset();
  localStorage.clear();
});

describe('sign-out and the preferences snapshot', () => {
  const STORE_MODULE_LOAD_MS = 60_000;

  beforeAll(async () => {
    await cleanupAllStores();
  }, STORE_MODULE_LOAD_MS);

  it('drops the signed-out account snapshot so the next account reads its own', async () => {
    let storedName = '';
    fetchMock.mockImplementation(async (url: unknown) =>
      url === MANAGED_CLOUD_SETTINGS_PREFERENCES_PATH
        ? settingsFor(storedName)
        : { ok: false, status: 503, json: async () => ({}) },
    );
    expect(await fetchStoredPreferenceNamespace('general')).toEqual({ preferredName: '' });

    await cleanupAllStores();

    storedName = 'Sam';
    expect(await fetchStoredPreferenceNamespace('general')).toEqual({ preferredName: 'Sam' });
    const preferenceReads = fetchMock.mock.calls.filter(
      ([url]) => url === MANAGED_CLOUD_SETTINGS_PREFERENCES_PATH,
    );
    expect(preferenceReads).toHaveLength(2);
  });
});
