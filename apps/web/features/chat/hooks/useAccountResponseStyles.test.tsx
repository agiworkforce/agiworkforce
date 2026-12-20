import { act, renderHook } from '@testing-library/react';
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

const { useStyleStore } = await import('@features/chat/stores/style-store');
const { cleanupAllStores } = await import('@shared/stores/authentication-store');
const { useAccountResponseStyles } = await import('./useAccountResponseStyles');

function style(id: string, name: string) {
  return {
    id,
    name,
    instruction: `Write like ${name}.`,
    sampleText: '',
    createdAt: '2026-12-01T00:00:00.000Z',
  };
}

const STYLES_BY_SESSION: Record<string, ReturnType<typeof style>[]> = {
  user_a: [style('style-a', 'Account A house style')],
  user_b: [style('style-b', 'Account B house style')],
};

// Whose session cookie the browser would send; the server answers for that account alone.
let sessionCookie: string | null = null;

function shownStyleIds(): string[] {
  return useStyleStore.getState().customStyles.map((entry) => entry.id);
}

function savedStyleIds(): string[][] {
  return mocks.save.mock.calls.map(([, payload]) =>
    (payload as { customStyles: Array<{ id: string }> }).customStyles.map((entry) => entry.id),
  );
}

async function settle(): Promise<void> {
  await act(async () => {
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function composerSignedInAsA() {
  sessionCookie = 'user_a';
  const view = renderHook(({ userId }) => useAccountResponseStyles(userId), {
    initialProps: { userId: 'user_a' as string | null },
  });
  await settle();
  expect(shownStyleIds()).toEqual(['style-a']);
  return view;
}

async function expectStylesOfBReadAndEditable(): Promise<void> {
  expect(shownStyleIds()).toEqual(['style-b']);
  let createdByB = '';
  act(() => {
    createdByB = useStyleStore.getState().addCustomStyle('Made by B', 'Be warm.', '');
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(700);
  });
  expect(savedStyleIds()).toEqual([['style-b', createdByB]]);
}

interface HeldRead {
  answer: () => void;
  fail: () => void;
}

// Reads that stay in flight until the test answers them, each for the account the cookie named
// when it was sent.
function holdReads(): HeldRead[] {
  const held: HeldRead[] = [];
  mocks.fetchStored.mockImplementation(() => {
    const account = sessionCookie;
    return new Promise((resolve, reject) => {
      held.push({
        answer: () => resolve({ customStyles: account ? STYLES_BY_SESSION[account] : [] }),
        fail: () => reject(new Error('The network dropped the read')),
      });
    });
  });
  return held;
}

async function settleAfter(step: () => void): Promise<void> {
  await act(async () => {
    step();
  });
  await settle();
}

function addStyle(name: string): string {
  let created = '';
  act(() => {
    created = useStyleStore.getState().addCustomStyle(name, 'Be brief.', '');
  });
  return created;
}

async function passSaveDelay(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(700);
  });
}

// The cleanup loads every account store; the first load must not eat a test's time.
beforeAll(async () => {
  await cleanupAllStores();
}, 60_000);

beforeEach(async () => {
  await cleanupAllStores();
  vi.useFakeTimers();
  mocks.save.mockClear();
  mocks.fetchStored.mockReset();
  mocks.fetchStored.mockImplementation(async () => {
    if (!sessionCookie) throw new Error('Not signed in');
    return { customStyles: STYLES_BY_SESSION[sessionCookie] };
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('response styles in a composer that stays mounted across an account change', () => {
  it('reads the next account when the cleanup lands before the signed-in user changes', async () => {
    const view = await composerSignedInAsA();

    sessionCookie = 'user_b';
    await act(async () => {
      await cleanupAllStores();
    });
    await settle();
    view.rerender({ userId: 'user_b' });
    await settle();

    await expectStylesOfBReadAndEditable();
    view.unmount();
  });

  it('reads the next account when the signed-in user changes before the cleanup lands', async () => {
    const view = await composerSignedInAsA();

    sessionCookie = 'user_b';
    view.rerender({ userId: 'user_b' });
    await settle();
    await act(async () => {
      await cleanupAllStores();
    });
    await settle();

    await expectStylesOfBReadAndEditable();
    view.unmount();
  });

  it('reads the next account on a sign-in that follows a sign-out', async () => {
    const view = await composerSignedInAsA();

    sessionCookie = null;
    await act(async () => {
      await cleanupAllStores();
    });
    view.rerender({ userId: null });
    await settle();
    expect(shownStyleIds()).toEqual([]);

    sessionCookie = 'user_b';
    view.rerender({ userId: 'user_b' });
    await settle();

    await expectStylesOfBReadAndEditable();
    view.unmount();
  });
});

describe('response style reads that overlap', () => {
  async function composerWhoseUserArrivesAfterMount() {
    const reads = holdReads();
    sessionCookie = 'user_a';
    const view = renderHook(({ userId }) => useAccountResponseStyles(userId), {
      initialProps: { userId: null as string | null },
    });
    await settle();
    view.rerender({ userId: 'user_a' });
    await settle();
    expect(reads).toHaveLength(2);
    return { reads, view };
  }

  it('keeps a style made while two reads for one account are in flight', async () => {
    const { reads, view } = await composerWhoseUserArrivesAfterMount();

    const created = addStyle('Made between two reads');
    await settleAfter(() => reads[0]?.answer());
    await settleAfter(() => reads[1]?.answer());

    expect(shownStyleIds()).toEqual(['style-a', created]);
    await passSaveDelay();
    expect(savedStyleIds()).toEqual([['style-a', created]]);
    view.unmount();
  });

  it('keeps a style the next account makes while its two reads are in flight', async () => {
    const view = await composerSignedInAsA();
    const reads = holdReads();

    sessionCookie = 'user_b';
    await act(async () => {
      await cleanupAllStores();
    });
    await settle();
    view.rerender({ userId: 'user_b' });
    await settle();
    expect(reads).toHaveLength(2);

    const created = addStyle('Made by B between two reads');
    await settleAfter(() => reads[0]?.answer());
    await settleAfter(() => reads[1]?.answer());

    expect(shownStyleIds()).toEqual(['style-b', created]);
    await passSaveDelay();
    expect(savedStyleIds()).toEqual([['style-b', created]]);
    view.unmount();
  });

  it('ignores an older read that answers after the newer one', async () => {
    const { reads, view } = await composerWhoseUserArrivesAfterMount();

    await settleAfter(() => reads[1]?.answer());
    const created = addStyle('Made after the newer read');
    await settleAfter(() => reads[0]?.answer());

    expect(shownStyleIds()).toEqual(['style-a', created]);
    await passSaveDelay();
    expect(savedStyleIds()).toEqual([['style-a', created]]);
    view.unmount();
  });

  it('saves a style when the older read answers and the newest read fails', async () => {
    const { reads, view } = await composerWhoseUserArrivesAfterMount();

    const created = addStyle('Made before the newest read failed');
    await settleAfter(() => reads[0]?.answer());
    await settleAfter(() => reads[1]?.fail());
    await passSaveDelay();

    // One read of this account answered, so its list is known and the style is saved.
    expect(reads).toHaveLength(2);
    expect(shownStyleIds()).toEqual(['style-a', created]);
    expect(savedStyleIds()).toEqual([['style-a', created]]);
    view.unmount();
  });

  it('saves a style when the newest read fails before the older read answers', async () => {
    const { reads, view } = await composerWhoseUserArrivesAfterMount();

    const created = addStyle('Made before either read settled');
    await settleAfter(() => reads[1]?.fail());
    await settleAfter(() => reads[0]?.answer());
    await passSaveDelay();

    expect(reads).toHaveLength(2);
    expect(shownStyleIds()).toEqual(['style-a', created]);
    expect(savedStyleIds()).toEqual([['style-a', created]]);
    view.unmount();
  });

  it('keeps a style made while a later read is in flight', async () => {
    const view = await composerSignedInAsA();
    const reads = holdReads();

    await settleAfter(() => void useStyleStore.getState().hydrateFromServer());
    expect(reads).toHaveLength(1);
    const created = addStyle('Made during a later read');
    await passSaveDelay();
    // The read was sent before the save, so its answer does not hold the new style.
    await settleAfter(() => reads[0]?.answer());
    await passSaveDelay();

    expect(shownStyleIds()).toEqual(['style-a', created]);
    expect(savedStyleIds().length).toBeGreaterThan(0);
    for (const saved of savedStyleIds()) expect(saved).toEqual(['style-a', created]);
    view.unmount();
  });

  it('holds a style for the next read when every read fails', async () => {
    const { reads, view } = await composerWhoseUserArrivesAfterMount();

    const created = addStyle('Made before both reads failed');
    await settleAfter(() => reads[0]?.fail());
    await settleAfter(() => reads[1]?.fail());
    await passSaveDelay();

    // Nothing was read for certain, so nothing is written over the account's copy.
    expect(mocks.save).not.toHaveBeenCalled();
    expect(shownStyleIds()).toContain(created);

    await settleAfter(() => void useStyleStore.getState().hydrateFromServer());
    expect(reads).toHaveLength(3);
    await settleAfter(() => reads[2]?.answer());
    await passSaveDelay();

    expect(shownStyleIds()).toEqual(['style-a', created]);
    expect(savedStyleIds()).toEqual([['style-a', created]]);
    view.unmount();
  });
});
