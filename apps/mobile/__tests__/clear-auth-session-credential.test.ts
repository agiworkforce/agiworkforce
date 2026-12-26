const mockKeychain = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 'after-first-unlock',
  getItemAsync: async (key: string) => mockKeychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockKeychain.set(key, value),
  deleteItemAsync: async (key: string) => {
    mockKeychain.delete(key);
  },
}));
const mockStorage = new Map<string, string>();
jest.mock('@/lib/mmkv', () => ({
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => mockStorage.set(key, value),
    delete: (key: string) => mockStorage.delete(key),
  },
}));
const mockClerk: { client?: { signedInSessions: { id: string }[] }; signOut: jest.Mock } = {
  signOut: jest.fn(),
};
jest.mock('@clerk/expo', () => ({ getClerkInstance: () => mockClerk }));

import { clearAuthSession } from '@/services/authSession';
import { CLERK_CLIENT_TOKEN_KEY } from '@/src/features/auth/services/clerkCredential';
import {
  __resetClerkSessionRecordForTests,
  isLoggedOutClerkSession,
  rememberClerkSessions,
} from '@/src/features/auth/services/clerkSessionRecord';

beforeEach(() => {
  mockKeychain.clear();
  __resetClerkSessionRecordForTests();
  mockStorage.clear();
  mockKeychain.set(CLERK_CLIENT_TOKEN_KEY, 'client-token');
  mockClerk.signOut.mockReset().mockResolvedValue(undefined);
  mockClerk.client = undefined;
});

describe('the App Lock reset sign-out', () => {
  it('leaves no credential when Clerk has not loaded on the lock screen', async () => {
    rememberClerkSessions(['sess_a']);
    await clearAuthSession();
    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(false);
    expect(mockStorage.size).toBe(0);
    expect(isLoggedOutClerkSession('sess_a')).toBe(true);
  });

  it('leaves no credential when Clerk still lists the session afterwards', async () => {
    mockClerk.client = { signedInSessions: [{ id: 'sess_b' }] };
    await clearAuthSession();
    expect(isLoggedOutClerkSession('sess_b')).toBe(true);
    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(false);
  });

  it('needs no clearing when the server ended the session', async () => {
    mockClerk.client = { signedInSessions: [] };
    await clearAuthSession();
    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(true);
    expect(mockStorage.size).toBe(0);
  });
});
