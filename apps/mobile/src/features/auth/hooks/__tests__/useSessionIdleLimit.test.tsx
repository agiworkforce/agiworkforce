import React from 'react';
import { Alert, AppState, Keyboard, Text, View, type AppStateStatus } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

const mockStorage = new Map<string, string>();
jest.mock('@/lib/mmkv', () => ({
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => mockStorage.set(key, value),
    delete: (key: string) => mockStorage.delete(key),
  },
}));

const mockSignOut = jest.fn(async (): Promise<void> => undefined);
let mockSessionId: string | null = 'sess_a';
let mockAuth: {
  isClerkSignedIn: boolean;
  isClerkLoaded: boolean;
  clerkUserId: string | null;
  signOut: typeof mockSignOut;
} = { isClerkSignedIn: true, isClerkLoaded: true, clerkUserId: 'account-a', signOut: mockSignOut };
let mockRecordedOwner: string | null = null;
let mockClerk = { client: { id: 'client_1', signedInSessions: [] as { id: string }[] } };
jest.mock('@/src/features/accounts/deviceAccounts', () => ({
  getDeviceAccountsClerk: () => mockClerk,
  activeDeviceSessionId: () => mockSessionId,
}));
jest.mock('@/src/features/auth/store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: typeof mockAuth) => unknown) => selector(mockAuth),
    { getState: () => mockAuth },
  ),
}));

jest.mock('@/src/features/auth/services/cloudAccountSession', () => ({
  captureCloudAccountEpoch: () => ({ ownerId: mockAuth.clerkUserId, epoch: 1 }),
  isCloudAccountEpochCurrent: () => true,
  recordedCloudAccountOwnerId: () => mockRecordedOwner,
}));

const mockFetchSessionTimeout = jest.fn();
jest.mock('@/src/features/settings/account-security/service', () => ({
  fetchSessionTimeout: (...args: unknown[]) => mockFetchSessionTimeout(...args),
}));

const mockPost = jest.fn(async (..._args: unknown[]) => ({ recorded: true }));
jest.mock('@/services/api', () => ({ api: { post: (...args: unknown[]) => mockPost(...args) } }));

import { useSessionIdleLimit } from '@/src/features/auth/hooks/useSessionIdleLimit';
import { isPastIdleLimit } from '@/src/features/auth/services/sessionIdleLimit';

const MINUTE = 60_000;
let appStateListener: ((state: AppStateStatus) => void) | null = null;

function Shell() {
  const { noteTouch, hidden, retry } = useSessionIdleLimit();
  return (
    <View testID="shell" onStartShouldSetResponderCapture={noteTouch}>
      <Text>{hidden ? `hidden: ${hidden}` : 'app'}</Text>
      <Text onPress={retry}>retry</Text>
    </View>
  );
}

function shows(account: { userId: string; sessionId: string } | null) {
  mockAuth = {
    ...mockAuth,
    isClerkSignedIn: account !== null,
    clerkUserId: account?.userId ?? null,
  };
  mockSessionId = account?.sessionId ?? null;
}

/** The sessions the SDK lists, or its placeholder when it is offline and kept no copy. */
function lists(sessionIds: string[] | 'nothing it knows') {
  const known = sessionIds !== 'nothing it knows';
  mockClerk = {
    client: {
      id: known ? 'client_1' : 'client_DUMMY_ID',
      signedInSessions: known ? sessionIds.map((id) => ({ id })) : [],
    },
  };
}

/** What the store does once the session is over. */
function loggedOut() {
  shows(null);
  lists([]);
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.useFakeTimers({ now: 1_000_000_000 });
  mockStorage.clear();
  mockSignOut.mockReset().mockResolvedValue(undefined);
  mockPost.mockClear();
  mockFetchSessionTimeout.mockResolvedValue(15);
  mockSessionId = 'sess_a';
  lists(['sess_a']);
  mockRecordedOwner = null;
  mockAuth = {
    isClerkSignedIn: true,
    isClerkLoaded: true,
    clerkUserId: 'account-a',
    signOut: mockSignOut,
  };
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _event: string,
    listener: (state: AppStateStatus) => void,
  ) => {
    appStateListener = listener;
    return { remove: jest.fn() };
  }) as never);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('isPastIdleLimit', () => {
  it('measures only a limit the person picked', () => {
    expect(isPastIdleLimit(0, 0, 100 * MINUTE)).toBe(false);
    expect(isPastIdleLimit(0, 15, 14 * MINUTE)).toBe(false);
    expect(isPastIdleLimit(0, 15, 15 * MINUTE)).toBe(true);
    expect(isPastIdleLimit(null, 15, 100 * MINUTE)).toBe(false);
  });
});

describe('the session timeout on the phone', () => {
  it('logs out after the picked time without a touch while the app is open', async () => {
    const screen = render(<Shell />);
    await flush();
    mockSignOut.mockImplementationOnce(async () => loggedOut());
    act(() => {
      jest.advanceTimersByTime(16 * MINUTE);
    });
    await flush();
    screen.rerender(<Shell />);
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockSignOut).toHaveBeenCalledWith({ keepUnsentWork: true });
    expect(screen.getByText('app')).toBeOnTheScreen();
    expect(Alert.alert).toHaveBeenCalledWith('Logged out', expect.stringContaining('15 minutes'));
  });

  it('hides the account until it is logged out, tries again by itself, and says nothing happened', async () => {
    mockSignOut.mockRejectedValue(new Error('Network request failed') as never);
    const screen = render(<Shell />);
    await flush();
    act(() => {
      jest.advanceTimersByTime(16 * MINUTE);
    });
    await flush();

    expect(screen.getByText('hidden: failed')).toBeOnTheScreen();
    expect(Alert.alert).not.toHaveBeenCalled();

    const lastUse = mockStorage.get('session.last-active:account-a');
    mockPost.mockClear();
    fireEvent(screen.getByTestId('shell'), 'startShouldSetResponderCapture');
    expect(mockStorage.get('session.last-active:account-a')).toBe(lastUse);
    expect(mockPost).not.toHaveBeenCalled();
    const tries = mockSignOut.mock.calls.length;
    act(() => {
      jest.advanceTimersByTime(MINUTE);
    });
    await flush();
    expect(mockSignOut.mock.calls.length).toBeGreaterThan(tries);
    expect(screen.getByText('hidden: failed')).toBeOnTheScreen();

    mockSignOut.mockReset().mockImplementation(async () => loggedOut());
    fireEvent.press(screen.getByText('retry'));
    await flush();
    screen.rerender(<Shell />);
    expect(screen.getByText('app')).toBeOnTheScreen();
    expect(Alert.alert).toHaveBeenCalledWith('Logged out', expect.stringContaining('15 minutes'));
  });

  it('is hidden from the first frame after a restart, with no connection and before the SDK has loaded', async () => {
    const first = render(<Shell />);
    await flush();
    first.unmount();
    jest.setSystemTime(Date.now() + 60 * MINUTE);
    mockFetchSessionTimeout.mockRejectedValue(new Error('offline'));
    mockSignOut.mockRejectedValue(new Error('offline') as never);
    mockAuth = { ...mockAuth, isClerkLoaded: false, isClerkSignedIn: false, clerkUserId: null };
    mockSessionId = null;
    mockRecordedOwner = 'account-a';

    const screen = render(<Shell />);
    expect(screen.getByText('hidden: leaving')).toBeOnTheScreen();
    await flush();
    expect(mockSignOut).not.toHaveBeenCalled();

    mockAuth = {
      ...mockAuth,
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: 'account-a',
    };
    mockSessionId = 'sess_a';
    screen.rerender(<Shell />);
    await flush();
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(screen.getByText('hidden: failed')).toBeOnTheScreen();
  });

  it('stays hidden after a restart although the clock was set back', async () => {
    mockSignOut.mockRejectedValue(new Error('offline') as never);
    const first = render(<Shell />);
    await flush();
    act(() => {
      jest.advanceTimersByTime(16 * MINUTE);
    });
    await flush();
    first.unmount();
    jest.setSystemTime(1_000_000_000);

    expect(render(<Shell />).getByText(/^hidden/)).toBeOnTheScreen();
    await flush();
  });

  async function limitUpAndNoLogOut() {
    mockSignOut.mockRejectedValue(new Error('offline') as never);
    const screen = render(<Shell />);
    await flush();
    act(() => {
      jest.advanceTimersByTime(16 * MINUTE);
    });
    await flush();
    expect(screen.getByText('hidden: failed')).toBeOnTheScreen();
    const now = async () => {
      screen.rerender(<Shell />);
      await flush();
    };
    return { screen, now };
  }

  it('hides the account again when the SDK showed nobody for a while and brings the session back', async () => {
    const { screen, now } = await limitUpAndNoLogOut();
    shows(null);
    lists('nothing it knows');
    await now();
    expect(Alert.alert).not.toHaveBeenCalled();

    shows({ userId: 'account-a', sessionId: 'sess_a' });
    lists(['sess_a']);
    await now();
    expect(screen.getByText(/^hidden/)).toBeOnTheScreen();
  });

  it('is found up from the first frame after a restart also when the account comes back later', async () => {
    const first = render(<Shell />);
    await flush();
    first.unmount();
    jest.setSystemTime(Date.now() + 60 * MINUTE);
    mockFetchSessionTimeout.mockRejectedValue(new Error('offline'));
    mockSignOut.mockRejectedValue(new Error('offline') as never);
    mockAuth = { ...mockAuth, isClerkLoaded: false };
    shows(null);
    mockRecordedOwner = 'account-a';
    const screen = render(<Shell />);
    await flush();
    mockRecordedOwner = null;
    lists('nothing it knows');
    screen.rerender(<Shell />);
    await flush();
    jest.setSystemTime(1_000_000_000);

    mockAuth = { ...mockAuth, isClerkLoaded: true };
    shows({ userId: 'account-a', sessionId: 'sess_a' });
    lists(['sess_a']);
    screen.rerender(<Shell />);
    await flush();
    expect(screen.getByText(/^hidden/)).toBeOnTheScreen();
  });

  it('hides the account again after a switch to another one and back', async () => {
    const { screen, now } = await limitUpAndNoLogOut();
    lists(['sess_a', 'sess_b']);
    shows({ userId: 'account-b', sessionId: 'sess_b' });
    await now();
    expect(screen.getByText('app')).toBeOnTheScreen();
    expect(Alert.alert).not.toHaveBeenCalled();

    shows({ userId: 'account-a', sessionId: 'sess_a' });
    await now();
    expect(screen.getByText(/^hidden/)).toBeOnTheScreen();
  });

  it('says so and forgets the limit when the session was ended elsewhere', async () => {
    const { now } = await limitUpAndNoLogOut();
    loggedOut();
    await now();

    expect(Alert.alert).toHaveBeenCalledWith('Logged out', expect.stringContaining('15 minutes'));
    expect(mockStorage.size).toBe(0);
  });

  it('does not measure a new sign-in of the same account by what the last session left', async () => {
    const first = render(<Shell />);
    await flush();
    first.unmount();
    jest.setSystemTime(Date.now() + 60 * MINUTE);
    mockSessionId = 'sess_new';

    const screen = render(<Shell />);
    await flush();
    expect(screen.getByText('app')).toBeOnTheScreen();
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('keeps a session that is being touched, and tells the server it is in use', async () => {
    const screen = render(<Shell />);
    await flush();
    for (let minute = 0; minute < 20; minute += 5) {
      act(() => {
        jest.advanceTimersByTime(5 * MINUTE);
      });
      fireEvent(screen.getByTestId('shell'), 'startShouldSetResponderCapture');
    }
    await flush();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledWith('/api/me/session-heartbeat', undefined, {
      accountEpoch: { ownerId: 'account-a', epoch: 1 },
    });
  });

  it('logs out when the app comes back after the picked time in the background', async () => {
    render(<Shell />);
    await flush();
    act(() => appStateListener?.('background'));
    jest.setSystemTime(Date.now() + 30 * MINUTE);
    act(() => appStateListener?.('active'));
    await flush();
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('logs out on a cold start long after the last touch', async () => {
    mockStorage.set('session.last-active:account-a', String(Date.now() - 60 * MINUTE));
    render(<Shell />);
    await flush();
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('never logs out when no limit was picked', async () => {
    mockFetchSessionTimeout.mockResolvedValue(0);
    render(<Shell />);
    await flush();
    act(() => {
      jest.advanceTimersByTime(600 * MINUTE);
    });
    await flush();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('counts an open keyboard as use', async () => {
    jest.mocked(Keyboard.isVisible).mockReturnValue(true);
    render(<Shell />);
    await flush();
    act(() => {
      jest.advanceTimersByTime(40 * MINUTE);
    });
    await flush();
    expect(mockSignOut).not.toHaveBeenCalled();
  });
});
