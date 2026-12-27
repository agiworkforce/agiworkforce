const mockKeychain = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockKeychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockKeychain.set(key, value),
  deleteItemAsync: async (key: string) => void mockKeychain.delete(key),
}));
let mockClerk: Record<string, unknown> = {};
jest.mock('@clerk/expo', () => ({ getClerkInstance: () => mockClerk }));

import { clearAuthSession } from '@/services/authSession';
import { withSignInService } from '@/test-utils/clerkDouble';
import { CLERK_PUBLISHABLE_KEY } from '@/src/integrations/clerk';
import {
  __resetClerkSessionRecordForTests,
  isLoggedOutClerkSession,
} from '@/src/features/auth/services/clerkSessionRecord';
import {
  CLERK_CLIENT_TOKEN_KEY,
  clerkResourceCacheBase,
} from '@/src/features/auth/services/storedSignIn';

function loadedClerk() {
  const clerk = {
    session: { id: 'sess_a' } as { id: string } | null,
    client: { signedInSessions: [{ id: 'sess_a' }] },
    setActive: async () => undefined,
  };
  mockClerk = clerk;
  return withSignInService(clerk);
}

beforeEach(() => {
  mockKeychain.clear();
  __resetClerkSessionRecordForTests();
  mockKeychain.set(CLERK_CLIENT_TOKEN_KEY, 'client-token');
  const copy = `${clerkResourceCacheBase('__clerk_cache_client', CLERK_PUBLISHABLE_KEY)}-A`;
  mockKeychain.set(copy.replace(/-A$/, '-latest'), 'A');
  mockKeychain.set(`${copy}-complete`, 'true');
  mockKeychain.set(`${copy}-metadata`, JSON.stringify({ totalChunks: 1 }));
  mockKeychain.set(`${copy}-chunk-0`, JSON.stringify({ sessions: [{ id: 'sess_a' }] }));
});

describe('the App Lock reset sign-out', () => {
  it('leaves no credential when Clerk has not loaded on the lock screen, and refuses its session', async () => {
    mockClerk = { loaded: false };

    await expect(clearAuthSession()).resolves.toEqual({ restartNeeded: true });

    expect([...mockKeychain.keys()].filter((key) => key.startsWith('__clerk_'))).toEqual([]);
    expect(isLoggedOutClerkSession('sess_a')).toBe(true);
  });

  it('changes nothing when nobody can say that the session ended', async () => {
    loadedClerk().reachable = false;
    const onLeaving = jest.fn();

    await expect(clearAuthSession(onLeaving)).rejects.toMatchObject({ session: 'unknown' });

    expect(onLeaving).not.toHaveBeenCalled();
    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(true);
    expect(isLoggedOutClerkSession('sess_a')).toBe(false);
  });

  it('needs no clearing when the service ended the session', async () => {
    const service = loadedClerk();

    await expect(clearAuthSession()).resolves.toEqual({ restartNeeded: false });

    expect(service.ended).toEqual(['sess_a']);
    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(true);
  });
});
