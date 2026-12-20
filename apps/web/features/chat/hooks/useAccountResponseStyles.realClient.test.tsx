import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type ClerkSessionModule = typeof import('@/lib/clerk-session');
type ClientCsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ClientCsrfModule>()),
  getCsrfToken: vi.fn(async () => 'csrf'),
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => headers),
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

const { RESPONSE_STYLE_PREFERENCES_NAMESPACE: STYLE_NAMESPACE, useStyleStore } =
  await import('@features/chat/stores/style-store');
const { cleanupAllStores } = await import('@shared/stores/authentication-store');
const { forgetPreferencesAccount } = await import('@/app/settings/_lib/preferences-client');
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
const saves: Array<{ account: string | null; styleIds: string[] }> = [];
// While set, a read waits here after it was sent, as a slow network would hold it.
let readGate: Promise<void> | null = null;

function answer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function serveAccountsByCookie(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const account = sessionCookie;
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as {
          namespace: string;
          value?: { customStyles?: Array<{ id: string }> };
        };
        if (body.namespace === STYLE_NAMESPACE) {
          saves.push({
            account,
            styleIds: (body.value?.customStyles ?? []).map((entry) => entry.id),
          });
        }
        return answer({ version: null });
      }
      if (readGate) await readGate;
      if (!account) return answer({ error: 'Not signed in' }, 401);
      return answer({
        settings: { [STYLE_NAMESPACE]: { customStyles: STYLES_BY_SESSION[account] } },
        version: null,
      });
    }),
  );
}

function holdReads(): () => void {
  let release = () => {};
  readGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => {
    readGate = null;
    release();
  };
}

async function settleAfter(step: () => void): Promise<void> {
  await act(async () => {
    step();
  });
  await settle();
}

function shownStyleIds(): string[] {
  return useStyleStore.getState().customStyles.map((entry) => entry.id);
}

async function settle(): Promise<void> {
  await act(async () => {
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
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

async function expectStylesOfBReadAndSavedForB(): Promise<void> {
  expect(shownStyleIds()).toEqual(['style-b']);
  let createdByB = '';
  act(() => {
    createdByB = useStyleStore.getState().addCustomStyle('Made by B', 'Be warm.', '');
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(700);
  });
  await settle();
  expect(saves).toEqual([{ account: 'user_b', styleIds: ['style-b', createdByB] }]);
}

// The cleanup loads every account store; the first load must not eat a test's time.
beforeAll(async () => {
  serveAccountsByCookie();
  await cleanupAllStores();
}, 60_000);

beforeEach(async () => {
  sessionCookie = null;
  readGate = null;
  serveAccountsByCookie();
  await cleanupAllStores();
  vi.useFakeTimers();
  saves.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('response styles across an account change, read through the real preferences client', () => {
  it('reads the next account when the cleanup lands before the signed-in user changes', async () => {
    const view = await composerSignedInAsA();

    sessionCookie = 'user_b';
    await act(async () => {
      await cleanupAllStores();
    });
    await settle();
    view.rerender({ userId: 'user_b' });
    await settle();

    await expectStylesOfBReadAndSavedForB();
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

    await expectStylesOfBReadAndSavedForB();
    view.unmount();
  });

  // The cleanup runs its steps side by side, so the style store can be emptied before the
  // settings client forgets the account it cached.
  it('does not answer the next account from settings cached for the previous one', async () => {
    const view = await composerSignedInAsA();

    sessionCookie = 'user_b';
    view.rerender({ userId: 'user_b' });
    await settle();
    await settleAfter(() => useStyleStore.getState().resetOnLogout());
    await settleAfter(() => forgetPreferencesAccount());

    await expectStylesOfBReadAndSavedForB();
    view.unmount();
  });

  it('reads again when the settings client forgets the account while the read is in flight', async () => {
    const view = await composerSignedInAsA();

    sessionCookie = 'user_b';
    const release = holdReads();
    await settleAfter(() => useStyleStore.getState().resetOnLogout());
    await settleAfter(() => forgetPreferencesAccount());
    release();
    await settle();

    await expectStylesOfBReadAndSavedForB();
    view.unmount();
  });
});
