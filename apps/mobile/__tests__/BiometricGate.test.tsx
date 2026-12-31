import { renderHook, act } from '@testing-library/react-native';

const mockAuthenticateAsync = jest.fn();
const mockHasHardwareAsync = jest.fn();
const mockIsEnrolledAsync = jest.fn();
jest.mock('expo-local-authentication', () => ({
  authenticateAsync: (...args: unknown[]) => mockAuthenticateAsync(...args),
  hasHardwareAsync: () => mockHasHardwareAsync(),
  isEnrolledAsync: () => mockIsEnrolledAsync(),
}));

let mockBiometricLockEnabledFlag = true;
jest.mock('@/lib/biometricFlagStore', () => ({
  useBiometricFlag: (selector: (s: { enabled: boolean; hydrated: boolean }) => unknown) =>
    selector({ enabled: mockBiometricLockEnabledFlag, hydrated: true }),
  hydrateBiometricFlag: jest.fn().mockResolvedValue(undefined),
}));

import { AppState, type AppStateStatus } from 'react-native';

import { useBiometricGate } from '../src/features/auth/hooks/useBiometricGate';

const appStateListeners: Array<(state: AppStateStatus) => void> = [];
jest
  .spyOn(AppState, 'addEventListener')
  .mockImplementation((_event: string, handler: (state: AppStateStatus) => void) => {
    appStateListeners.push(handler);
    return {
      remove: () => {
        const index = appStateListeners.indexOf(handler);
        if (index >= 0) appStateListeners.splice(index, 1);
      },
    } as ReturnType<typeof AppState.addEventListener>;
  });

let consoleWarnSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.EXPO_PUBLIC_AGI_VISUAL_QA_DISABLE_BIOMETRIC;
  consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockBiometricLockEnabledFlag = true;
});

afterEach(() => {
  consoleWarnSpy.mockRestore();
});

describe('useBiometricGate, fail-closed on error', () => {
  it('stays locked when authenticateAsync throws', async () => {
    mockHasHardwareAsync.mockResolvedValue(true);
    mockIsEnrolledAsync.mockResolvedValue(true);
    mockAuthenticateAsync.mockRejectedValue(new Error('ERR_LOCKOUT'));

    const { result } = renderHook(() => useBiometricGate());

    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.authenticate();
    });

    expect(returned).toBe(false);
    expect(result.current.isUnlocked).toBe(false);
  });

  it('stays locked when authenticateAsync returns {success: false}', async () => {
    mockHasHardwareAsync.mockResolvedValue(true);
    mockIsEnrolledAsync.mockResolvedValue(true);
    mockAuthenticateAsync.mockResolvedValue({ success: false, error: 'user_cancel' });

    const { result } = renderHook(() => useBiometricGate());

    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.authenticate();
    });

    expect(returned).toBe(false);
    expect(result.current.isUnlocked).toBe(false);
  });

  it('stays locked when hasHardwareAsync rejects (subsystem failure)', async () => {
    mockHasHardwareAsync.mockRejectedValue(new Error('boom'));
    mockIsEnrolledAsync.mockResolvedValue(true);
    mockAuthenticateAsync.mockResolvedValue({ success: true });

    const { result } = renderHook(() => useBiometricGate());

    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.authenticate();
    });

    expect(returned).toBe(false);
    expect(result.current.isUnlocked).toBe(false);
  });

  it('falls back to passcode when no biometric hardware/enrollment, stays locked if passcode fails', async () => {
    mockHasHardwareAsync.mockResolvedValue(false);
    mockIsEnrolledAsync.mockResolvedValue(false);
    mockAuthenticateAsync.mockResolvedValue({ success: false });

    const { result } = renderHook(() => useBiometricGate());

    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.authenticate();
    });

    expect(returned).toBe(false);
    expect(result.current.isUnlocked).toBe(false);
    expect(mockAuthenticateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ disableDeviceFallback: false }),
    );
  });

  it('unlocks via passcode fallback when no biometric AND passcode succeeds', async () => {
    mockHasHardwareAsync.mockResolvedValue(false);
    mockIsEnrolledAsync.mockResolvedValue(false);
    mockAuthenticateAsync.mockResolvedValue({ success: true });

    const { result } = renderHook(() => useBiometricGate());

    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.authenticate();
    });

    expect(returned).toBe(true);
    expect(result.current.isUnlocked).toBe(true);
  });

  it('unlocks when biometric authenticateAsync succeeds', async () => {
    mockHasHardwareAsync.mockResolvedValue(true);
    mockIsEnrolledAsync.mockResolvedValue(true);
    mockAuthenticateAsync.mockResolvedValue({ success: true });

    const { result } = renderHook(() => useBiometricGate());

    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.authenticate();
    });

    expect(returned).toBe(true);
    expect(result.current.isUnlocked).toBe(true);
  });
});

describe('useBiometricGate, switcher cover', () => {
  it('covers as the app leaves the foreground, before any prompt', async () => {
    mockAuthenticateAsync.mockResolvedValue({ success: true });
    mockHasHardwareAsync.mockResolvedValue(true);
    mockIsEnrolledAsync.mockResolvedValue(true);

    const { result } = renderHook(() => useBiometricGate());
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.isCovered).toBe(false);

    const listener = appStateListeners.at(-1);
    expect(listener).toBeDefined();

    const promptCallsBefore = mockAuthenticateAsync.mock.calls.length;
    act(() => listener!('inactive'));
    expect(result.current.isCovered).toBe(true);
    expect(mockAuthenticateAsync.mock.calls.length).toBe(promptCallsBefore);

    act(() => listener!('background'));
    expect(result.current.isCovered).toBe(true);
  });

  it('lifts the cover when the app comes back', async () => {
    mockAuthenticateAsync.mockResolvedValue({ success: true });
    mockHasHardwareAsync.mockResolvedValue(true);
    mockIsEnrolledAsync.mockResolvedValue(true);

    const { result } = renderHook(() => useBiometricGate());
    await act(async () => {
      await Promise.resolve();
    });

    const listener = appStateListeners.at(-1)!;
    act(() => listener('background'));
    expect(result.current.isCovered).toBe(true);

    await act(async () => {
      listener('active');
      await Promise.resolve();
    });
    expect(result.current.isCovered).toBe(false);
  });
});

describe('useBiometricGate, app-switch recovery', () => {
  async function mountUnlockedAt(clock: jest.SpyInstance, at: number) {
    mockHasHardwareAsync.mockResolvedValue(true);
    mockIsEnrolledAsync.mockResolvedValue(true);
    mockAuthenticateAsync.mockResolvedValue({ success: true });
    clock.mockReturnValue(at);

    const { result } = renderHook(() => useBiometricGate());
    await act(async () => {
      for (let tick = 0; tick < 8; tick += 1) await Promise.resolve();
    });
    expect(result.current.isUnlocked).toBe(true);
    return { result, listener: appStateListeners.at(-1)! };
  }

  it('locks on the way out, not only on the way back', async () => {
    const clock = jest.spyOn(Date, 'now');
    try {
      const { result, listener } = await mountUnlockedAt(clock, 1_000_000);
      const promptsBefore = mockAuthenticateAsync.mock.calls.length;

      act(() => listener('background'));

      expect(result.current.isUnlocked).toBe(false);
      expect(result.current.isLocked).toBe(true);
      expect(mockAuthenticateAsync.mock.calls.length).toBe(promptsBefore);
    } finally {
      clock.mockRestore();
    }
  });

  it('re-locks after a switcher peek that never reached background', async () => {
    const clock = jest.spyOn(Date, 'now');
    try {
      const { result, listener } = await mountUnlockedAt(clock, 1_000_000);
      const promptsBefore = mockAuthenticateAsync.mock.calls.length;

      act(() => listener('inactive'));
      clock.mockReturnValue(1_020_000);
      await act(async () => {
        listener('active');
        await Promise.resolve();
      });

      expect(mockAuthenticateAsync.mock.calls.length).toBeGreaterThan(promptsBefore);
      expect(result.current.isCovered).toBe(false);
    } finally {
      clock.mockRestore();
    }
  });

  it('does not re-prompt when the unlock sheet itself takes the app inactive', async () => {
    const clock = jest.spyOn(Date, 'now');
    try {
      const { result, listener } = await mountUnlockedAt(clock, 1_000_000);
      const promptsBefore = mockAuthenticateAsync.mock.calls.length;

      act(() => listener('inactive'));
      clock.mockReturnValue(1_000_400);
      await act(async () => {
        listener('active');
        await Promise.resolve();
      });

      expect(mockAuthenticateAsync.mock.calls.length).toBe(promptsBefore);
      expect(result.current.isUnlocked).toBe(true);
    } finally {
      clock.mockRestore();
    }
  });
});

describe('useBiometricGate, visual QA bypass', () => {
  it('unlocks in dev visual QA mode without calling OS authentication', async () => {
    process.env.EXPO_PUBLIC_AGI_VISUAL_QA_DISABLE_BIOMETRIC = '1';
    mockHasHardwareAsync.mockResolvedValue(true);
    mockIsEnrolledAsync.mockResolvedValue(true);
    mockAuthenticateAsync.mockResolvedValue({ success: false });

    const { result } = renderHook(() => useBiometricGate());

    expect(result.current.isUnlocked).toBe(true);
    expect(result.current.isLocked).toBe(false);

    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.authenticate();
    });

    expect(returned).toBe(true);
    expect(result.current.isUnlocked).toBe(true);
    expect(mockAuthenticateAsync).not.toHaveBeenCalled();
  });
});

describe('useBiometricGate, gate disabled', () => {
  it('never draws the lock while it is off, not even in the first drawing', () => {
    mockBiometricLockEnabledFlag = false;
    const drawn: boolean[] = [];

    renderHook(() => {
      const gate = useBiometricGate();
      drawn.push(gate.isReady && gate.isLocked);
      return gate;
    });

    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn).not.toContain(true);
  });

  it('always reports unlocked when biometricLockEnabled is false', async () => {
    mockBiometricLockEnabledFlag = false;
    mockAuthenticateAsync.mockResolvedValue({ success: false });

    const { result } = renderHook(() => useBiometricGate());

    expect(result.current.isUnlocked).toBe(true);

    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.authenticate();
    });

    expect(returned).toBe(true);
    expect(result.current.isUnlocked).toBe(true);
    expect(mockAuthenticateAsync).not.toHaveBeenCalled();
  });
});
