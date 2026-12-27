import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { signOutSdk } from '@/lib/identity/__tests__/sign-out-sdk-fixture';

const identity = vi.hoisted(() => ({ clerk: null as unknown }));

vi.mock('@clerk/nextjs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useClerk: () => identity.clerk,
}));

import { useAuthStore } from '@shared/stores/authentication-store';
import { StaleSessionRecovery } from './StaleSessionRecovery';

const HOUR = 60 * 60 * 1000;
const DRAFT = JSON.stringify({ accountId: 'user-1', text: 'half a sentence' });
const TOKEN = `h.${btoa(JSON.stringify({ sub: 'user-1', sid: 'session-1' }))}.s`;
const written: string[] = [];

const setClientCookie = (value: string) => {
  document.cookie = `__client_uat=${value}; path=/`;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubGlobal('location', { ...window.location, replace: vi.fn(), assign: vi.fn() });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 401 })),
  );
  localStorage.setItem('agi.cache-scope', 'user-1/personal');
  localStorage.setItem(
    'agi.session-note',
    JSON.stringify({ accountId: 'user-1', sessionId: 'session-1', endsAt: Date.now() + 12 * HOUR }),
  );
  localStorage.setItem('agi.artifact-draft:a1', DRAFT);
  vi.setSystemTime(Date.now() + 13 * HOUR);
  setClientCookie('1760000000');
  document.cookie = `__session=${TOKEN}; path=/`;
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    written.push(key);
    setItem.call(this, key, value);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  written.length = 0;
  document.cookie = '__client_uat=; path=/; max-age=0';
  document.cookie = '__session=; path=/; max-age=0';
  localStorage.clear();
  sessionStorage.clear();
});

it.each([
  ['still lists', ['session-1']],
  ['no longer lists', []],
])(
  'keeps the unsent words of a session that ran out, which the sign-in service %s',
  async (_which, sessions) => {
    const { clerk, state } = signOutSdk(sessions);
    // The answer of the service takes the client cookie along.
    const { client } = clerk;
    if (!client) throw new Error('The fixture has a client.');
    const { reload, removeSessions } = client;
    client.reload = async () => {
      await reload();
      setClientCookie('0');
    };
    client.removeSessions = async () => {
      await removeSessions();
      setClientCookie('0');
    };
    identity.clerk = clerk;
    // The page asks whose session this is before anything else, and is refused.
    await useAuthStore.getState().fetchUser();
    render(<StaleSessionRecovery loginUrl="/login?authRetry=1" alreadyRetried={false} />);

    await waitFor(() => expect(document.cookie).not.toContain('__session='));
    expect(state.alive).toEqual([]);
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(localStorage.getItem('agi.cache-scope')).toBeNull(), {
      timeout: 20_000,
    });

    expect(localStorage.getItem('agi.artifact-draft:a1')).toBeNull();
    expect(JSON.parse(localStorage.getItem('agi.unsent-work-kept:v1') ?? 'null')).toMatchObject({
      ownerId: 'user-1',
      entries: { 'agi.artifact-draft:a1': DRAFT },
    });
    expect(written).not.toContain('agi.logging-out');
  },
  60_000,
);
