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

const mockSignOut = jest.fn(async () => undefined);
let mockAuth = { isClerkSignedIn: true, clerkUserId: 'account-a', signOut: mockSignOut };
jest.mock('@/src/features/auth/store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: typeof mockAuth) => unknown) => selector(mockAuth),
    { getState: () => mockAuth },
  ),
}));

jest.mock('@/src/features/auth/services/cloudAccountSession', () => ({
  captureCloudAccountEpoch: () => ({ ownerId: mockAuth.clerkUserId, epoch: 1 }),
  isCloudAccountEpochCurrent: () => true,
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
  const noteTouch = useSessionIdleLimit();
  return (
    <View testID="shell" onStartShouldSetResponderCapture={noteTouch}>
      <Text>app</Text>
    </View>
  );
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
  mockSignOut.mockClear();
  mockPost.mockClear();
  mockFetchSessionTimeout.mockResolvedValue(15);
  mockAuth = { isClerkSignedIn: true, clerkUserId: 'account-a', signOut: mockSignOut };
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
    render(<Shell />);
    await flush();
    act(() => {
      jest.advanceTimersByTime(16 * MINUTE);
    });
    await flush();
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(Alert.alert).toHaveBeenCalledWith('Logged out', expect.stringContaining('15 minutes'));
  });

  it('says the log out failed, not that it happened, when the session could not be ended', async () => {
    const finishSignOut = jest.fn(async () => undefined);
    mockAuth = Object.assign(mockAuth, { finishSignOut });
    mockSignOut.mockRejectedValueOnce(
      Object.assign(new Error('Network request failed'), { code: 'network_error' }),
    );
    render(<Shell />);
    await flush();
    act(() => {
      jest.advanceTimersByTime(16 * MINUTE);
    });
    await flush();

    expect(Alert.alert).toHaveBeenCalledTimes(1);
    const [title, message, buttons] = jest.mocked(Alert.alert).mock.calls[0]!;
    expect(title).toBe('Log out failed');
    expect(message).toBe('Could not reach the server. Check your connection and try again.');
    buttons?.find((button) => button.text === 'Try again')?.onPress?.();
    await flush();
    expect(finishSignOut).toHaveBeenCalledTimes(1);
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
