import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type PreferencesClientModule = typeof import('@/app/settings/_lib/preferences-client');
type ClerkSessionModule = typeof import('@/lib/clerk-session');

const mocks = vi.hoisted(() => ({
  fetchStored: vi.fn(),
  save: vi.fn(async (_namespace: string, _payload: unknown) => ({ version: null })),
}));

vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal<PreferencesClientModule>()),
  fetchStoredPreferenceNamespace: mocks.fetchStored,
  savePreferenceNamespace: mocks.save,
}));
vi.mock('@shared/services/authentication-manager', () => ({
  authService: {
    getCurrentUser: vi.fn(async () => ({ user: null, error: 'signed out' })),
    logout: vi.fn(async () => ({ error: null })),
    isSessionSuperseded: vi.fn(() => false),
  },
}));
vi.mock('@/lib/clerk-session', async (importOriginal) => ({
  ...(await importOriginal<ClerkSessionModule>()),
  subscribeToClerkSessionChange: () => () => undefined,
}));

const { useStyleStore } = await import('./style-store');
const { cleanupAllStores } = await import('@shared/stores/authentication-store');

function style(id: string, name: string) {
  return {
    id,
    name,
    instruction: `Write like ${name}.`,
    sampleText: '',
    createdAt: '2026-12-01T00:00:00.000Z',
  };
}

const STYLE_OF_A = style('style-a', 'Account A house style');
const STYLE_OF_B = style('style-b', 'Account B house style');

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function savedStyleIds(): string[][] {
  return mocks.save.mock.calls.map(([, payload]) =>
    (payload as { customStyles: Array<{ id: string }> }).customStyles.map((entry) => entry.id),
  );
}

// The cleanup loads every account store; the first load must not eat a test's time.
beforeAll(async () => {
  await cleanupAllStores();
}, 60_000);

beforeEach(async () => {
  await cleanupAllStores();
  vi.useFakeTimers();
  mocks.fetchStored.mockReset();
  mocks.save.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('response styles across an account switch', () => {
  it('sends nothing for A after the switch and holds B edits until B styles are read', async () => {
    mocks.fetchStored.mockResolvedValueOnce({ customStyles: [STYLE_OF_A] });
    await useStyleStore.getState().hydrateFromServer();
    useStyleStore.getState().updateCustomStyle('style-a', { instruction: 'Edited by A.' });

    await cleanupAllStores();
    await vi.advanceTimersByTimeAsync(700);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(useStyleStore.getState().customStyles).toEqual([]);

    const createdByB = useStyleStore.getState().addCustomStyle('Made by B', 'Be warm.', '');
    await vi.advanceTimersByTimeAsync(700);
    expect(mocks.save).not.toHaveBeenCalled();

    mocks.fetchStored.mockResolvedValueOnce({ customStyles: [STYLE_OF_B] });
    await useStyleStore.getState().hydrateFromServer();
    await vi.advanceTimersByTimeAsync(700);

    expect(useStyleStore.getState().customStyles.map((entry) => entry.id)).toEqual([
      'style-b',
      createdByB,
    ]);
    expect(savedStyleIds()).toEqual([['style-b', createdByB]]);
  });

  it('neither applies nor trusts a read for A that answers after the switch', async () => {
    const readForA = deferred<{ customStyles: unknown[] }>();
    mocks.fetchStored.mockReturnValueOnce(readForA.promise);
    const hydrating = useStyleStore.getState().hydrateFromServer();

    await cleanupAllStores();
    readForA.resolve({ customStyles: [STYLE_OF_A] });
    await hydrating;
    expect(useStyleStore.getState().customStyles).toEqual([]);

    useStyleStore.getState().addCustomStyle('Made by B', 'Be warm.', '');
    await vi.advanceTimersByTimeAsync(700);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
