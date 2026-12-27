import React from 'react';
import { Alert, Platform } from 'react-native';
import { act, render } from '@testing-library/react-native';

const mockRemove = jest.fn();
const mockAddRevokeListener = jest.fn();
const mockCredentialState = jest.fn();
jest.mock('expo-apple-authentication', () => ({
  AppleAuthenticationCredentialState: { REVOKED: 0, AUTHORIZED: 1, NOT_FOUND: 2 },
  addRevokeListener: (...args: unknown[]) => mockAddRevokeListener(...args),
  getCredentialStateAsync: (user: string) => mockCredentialState(user),
}));

interface FakeSession {
  id: string;
  user: {
    externalAccounts: {
      provider: string;
      providerUserId: string;
      verification: { status: string };
    }[];
  };
}
const mockClerk: { session: FakeSession | null; client: { signedInSessions: FakeSession[] } } = {
  session: null,
  client: { signedInSessions: [] },
};
jest.mock('@clerk/expo', () => ({ getClerkInstance: () => mockClerk }));

import { AppleRevokeListener } from '@/src/features/auth/components/AppleRevokeListener';
import { useAuthStore } from '@/src/features/auth/store';

const originalOS = Platform.OS;
const signOut = jest.fn();

function runOn(os: 'ios' | 'android') {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
}

const session = (
  id: string,
  provider: 'apple' | 'google',
  status: 'verified' | 'unverified' = 'verified',
): FakeSession => ({
  id,
  user: {
    externalAccounts: [
      { provider, providerUserId: `${provider}-of-${id}`, verification: { status } },
    ],
  },
});

function signedInOnThisPhone(...sessions: FakeSession[]) {
  mockClerk.client.signedInSessions = sessions;
  mockClerk.session = sessions[0] ?? null;
}

async function revokeAndSettle() {
  revoke();
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function revoke() {
  const listener = mockAddRevokeListener.mock.calls.at(-1)?.[0] as () => void;
  act(() => listener());
}

describe('AppleRevokeListener', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAddRevokeListener.mockReturnValue({ remove: mockRemove });
    signOut.mockResolvedValue(undefined);
    useAuthStore.setState({ isClerkSignedIn: true, signOut });
    runOn('ios');
    signedInOnThisPhone(session('sess_a', 'apple'));
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { get: () => originalOS, configurable: true });
  });

  it('signs the person out when Apple reports the credential revoked', async () => {
    render(<AppleRevokeListener />);

    expect(mockAddRevokeListener).toHaveBeenCalledTimes(1);
    expect(signOut).not.toHaveBeenCalled();
    await revokeAndSettle();

    expect(signOut.mock.calls).toEqual([[{ sessionId: 'sess_a' }]]);
  });

  it('leaves an account that does not use Sign in with Apple, and ends the one that does', async () => {
    signedInOnThisPhone(session('sess_google', 'google'), session('sess_apple', 'apple'));
    render(<AppleRevokeListener />);

    await revokeAndSettle();

    expect(signOut.mock.calls).toEqual([[{ sessionId: 'sess_apple' }]]);
  });

  it('leaves an account that only started to connect Apple', async () => {
    signedInOnThisPhone(session('sess_started', 'apple', 'unverified'));
    render(<AppleRevokeListener />);

    await revokeAndSettle();

    expect(signOut).not.toHaveBeenCalled();
  });

  it('asks Apple which of several accounts was revoked', async () => {
    signedInOnThisPhone(session('sess_a', 'apple'), session('sess_b', 'apple'));
    mockCredentialState.mockImplementation(async (user: string) =>
      user === 'apple-of-sess_b' ? 0 : 1,
    );
    render(<AppleRevokeListener />);

    await revokeAndSettle();

    expect(signOut.mock.calls).toEqual([[{ sessionId: 'sess_b' }]]);
  });

  it('removes the subscription when it unmounts', () => {
    const view = render(<AppleRevokeListener />);

    view.unmount();

    expect(mockRemove).toHaveBeenCalledTimes(1);
  });

  it('subscribes only while someone is signed in', () => {
    useAuthStore.setState({ isClerkSignedIn: false });
    const view = render(<AppleRevokeListener />);

    expect(mockAddRevokeListener).not.toHaveBeenCalled();

    act(() => useAuthStore.setState({ isClerkSignedIn: true }));
    expect(mockAddRevokeListener).toHaveBeenCalledTimes(1);

    act(() => useAuthStore.setState({ isClerkSignedIn: false }));
    expect(mockRemove).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });

  it('does nothing on Android', () => {
    runOn('android');

    render(<AppleRevokeListener />);

    expect(mockAddRevokeListener).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('does nothing when the native module is unavailable', () => {
    mockAddRevokeListener.mockReturnValue(undefined);

    const view = render(<AppleRevokeListener />);

    expect(() => view.unmount()).not.toThrow();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('survives the module throwing while it subscribes', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockAddRevokeListener.mockImplementation(() => {
      throw new Error('module missing');
    });

    const view = render(<AppleRevokeListener />);

    expect(() => view.unmount()).not.toThrow();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('says so, with another try, when the sign-out fails', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    signOut.mockRejectedValue(new Error('network'));
    render(<AppleRevokeListener />);

    await revokeAndSettle();

    expect(alert).toHaveBeenCalledWith(
      'Log out failed',
      expect.any(String),
      expect.arrayContaining([expect.objectContaining({ text: 'Try again' })]),
    );
    alert.mockRestore();
  });
});
