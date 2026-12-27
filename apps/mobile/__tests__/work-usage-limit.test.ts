/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('@/src/features/billing/nativePurchaseAvailability', () => ({
  NATIVE_PURCHASES_AVAILABLE: true,
}));
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

const mockPush = jest.fn();
const mockFetchUsageSnapshot = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (cb: () => void) => {
    const React = require('react');
    React.useEffect(() => cb(), [cb]);
  },
}));

jest.mock('../services/usage', () => ({
  fetchUsageSnapshot: () => mockFetchUsageSnapshot(),
}));

const mockStoredStrings = new Map<string, string>();

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb: () => void) => cb()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
  storage: {
    getString: (key: string) => mockStoredStrings.get(key),
    set: (key: string, value: string) => mockStoredStrings.set(key, value),
    delete: (key: string) => mockStoredStrings.delete(key),
  },
}));

import {
  exhaustedUsageRecoveryFromSnapshot,
  useWorkUsageLimit,
} from '../src/features/chat/hooks/useWorkUsageLimit';
import { useCloudUsageStore } from '../src/features/settings/cloud-usage/store';
import { useAuthStore } from '../src/features/auth/store';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';
import type { UsageSnapshot } from '../services/usage';

type Credits = NonNullable<UsageSnapshot['prepaidCredits']>;
const OWNER = 'usage-limit-owner';

function snapshot(
  overrides: Partial<UsageSnapshot> = {},
  credits: Partial<Credits> = {},
): UsageSnapshot {
  return {
    planTier: 'premium',
    usagePercentage: 40,
    usageResetAt: null,
    hasUsageRemaining: false,
    periodStart: null,
    periodEnd: null,
    subscriptionStatus: 'active',
    sessionUsagePercentage: 100,
    sessionResetAt: null,
    weeklyUsagePercentage: 60,
    weeklyResetAt: null,
    flagshipWeeklyUsagePercentage: 0,
    flagshipWeeklyResetAt: null,
    usageAllocation: 'provisioned',
    prepaidCredits: {
      purchased: { remaining: 0, overage_enabled: false },
      bonus: null,
      purchase_expiry: null,
      ...credits,
    } as Credits,
    ...overrides,
  };
}

describe('exhausted usage from a mobile usage snapshot', () => {
  it('blocks a paid plan with nothing left and offers Add credits', () => {
    expect(exhaustedUsageRecoveryFromSnapshot(snapshot())).toBe('add_credits');
  });

  it('stops blocking once the exhausted window has reset', () => {
    const resetAt = new Date(Date.now() - 60_000).toISOString();
    expect(exhaustedUsageRecoveryFromSnapshot(snapshot({ sessionResetAt: resetAt }))).toBeNull();
  });

  it('never blocks a just-subscribed account whose allocation is pending', () => {
    expect(exhaustedUsageRecoveryFromSnapshot(snapshot({ usageAllocation: 'pending' }))).toBeNull();
  });

  it('asks to turn on usage credits when bought credits are switched off', () => {
    expect(
      exhaustedUsageRecoveryFromSnapshot(
        snapshot({}, { purchased: { remaining: 25, overage_enabled: false } }),
      ),
    ).toBe('enable_usage_credits');
  });
});

describe('useWorkUsageLimit', () => {
  let appStateListener: ((state: AppStateStatus) => void) | undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    __resetCloudAccountSessionForTests();
    activateCloudAccount(OWNER);
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: true, clerkUserId: OWNER });
    useCloudUsageStore.getState().clear();
    mockStoredStrings.clear();
    appStateListener = undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      appStateListener = listener as (state: AppStateStatus) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('re-reads usage when the app becomes active and unblocks once usage is back', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(snapshot());
    const { result } = renderHook(() => useWorkUsageLimit({ metered: true }));
    await waitFor(() => expect(result.current.exhaustedRecovery).toBe('add_credits'));

    mockFetchUsageSnapshot.mockResolvedValue(snapshot({ hasUsageRemaining: true }));
    const callsBefore = mockFetchUsageSnapshot.mock.calls.length;
    await act(async () => {
      appStateListener?.('active');
    });

    expect(mockFetchUsageSnapshot.mock.calls.length).toBeGreaterThan(callsBefore);
    await waitFor(() => expect(result.current.exhaustedRecovery).toBeNull());
  });

  it('does not block while the latest usage read failed', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(snapshot());
    const { result } = renderHook(() => useWorkUsageLimit({ metered: true }));
    await waitFor(() => expect(result.current.exhaustedRecovery).toBe('add_credits'));

    mockFetchUsageSnapshot.mockRejectedValue(new Error('offline'));
    await act(async () => {
      appStateListener?.('active');
    });

    await waitFor(() => expect(useCloudUsageStore.getState().error).not.toBeNull());
    expect(result.current.exhaustedRecovery).toBeNull();
  });

  it('labels the recovery Turn on usage credits when bought credits are off', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(
      snapshot({}, { purchased: { remaining: 25, overage_enabled: false } }),
    );
    const { result } = renderHook(() => useWorkUsageLimit({ metered: true }));
    await waitFor(() => expect(result.current.exhaustedRecovery).toBe('enable_usage_credits'));
    expect(result.current.actionLabel).toBe('Turn on usage credits');
  });

  it('shows no warning and blocks nothing while the allocation is pending', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(snapshot({ usageAllocation: 'pending' }));
    const { result } = renderHook(() => useWorkUsageLimit({ metered: true }));
    await waitFor(() => expect(result.current.snapshot).not.toBeNull());
    expect(result.current.warning).toBeNull();
    expect(result.current.exhaustedRecovery).toBeNull();
  });

  it('blames neither the person nor the plan while Free is paused for everyone', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(
      snapshot({
        planTier: 'free',
        sessionUsagePercentage: 33,
        programStop: {
          reason: 'public_budget_exhausted',
          message: "Free cloud usage has reached today's shared limit. Upgrade to keep going.",
          resets_at: new Date(Date.now() + 4 * 60 * 60_000).toISOString(),
        },
      }),
    );
    const { result } = renderHook(() => useWorkUsageLimit({ metered: true }));
    await waitFor(() => expect(result.current.warning?.headline).toMatch(/used up for everyone/));
    expect(result.current.exhaustedRecovery).toBeNull();

    act(() => result.current.dismissWarning());
    expect(result.current.warning).toBeNull();
    expect(mockStoredStrings.size).toBe(0);
  });

  it('reads nothing and listens to nothing when not metered', async () => {
    renderHook(() => useWorkUsageLimit({ metered: false }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockFetchUsageSnapshot).not.toHaveBeenCalled();
    expect(appStateListener).toBeUndefined();
  });

  describe('dismissing the usage warning', () => {
    const resetAt = () => new Date(Date.now() + 3 * 24 * 60 * 60_000).toISOString();
    const nearLimit = (weeklyUsagePercentage: number) =>
      snapshot({
        hasUsageRemaining: true,
        sessionUsagePercentage: 10,
        weeklyUsagePercentage,
        weeklyResetAt: resetAt(),
      });

    it('stays hidden after the app restarts until usage reaches the next threshold', async () => {
      mockFetchUsageSnapshot.mockResolvedValue(nearLimit(80));
      const first = renderHook(() => useWorkUsageLimit({ metered: true }));
      await waitFor(() => expect(first.result.current.warning).not.toBeNull());
      act(() => first.result.current.dismissWarning());
      expect(first.result.current.warning).toBeNull();
      first.unmount();
      useCloudUsageStore.getState().clear();

      const restarted = renderHook(() => useWorkUsageLimit({ metered: true }));
      await waitFor(() => expect(restarted.result.current.snapshot).not.toBeNull());
      expect(restarted.result.current.warning).toBeNull();
      restarted.unmount();
      useCloudUsageStore.getState().clear();

      mockFetchUsageSnapshot.mockResolvedValue(nearLimit(95));
      const escalated = renderHook(() => useWorkUsageLimit({ metered: true }));
      await waitFor(() => expect(escalated.result.current.warning?.severity).toBe('critical'));
    });

    it('hides the warning in every notice on screen once it is dismissed in one', async () => {
      mockFetchUsageSnapshot.mockResolvedValue(nearLimit(80));
      const chatTab = renderHook(() => useWorkUsageLimit({ metered: true }));
      const thread = renderHook(() => useWorkUsageLimit({ metered: true }));
      await waitFor(() => expect(chatTab.result.current.warning).not.toBeNull());
      await waitFor(() => expect(thread.result.current.warning).not.toBeNull());

      act(() => thread.result.current.dismissWarning());

      expect(thread.result.current.warning).toBeNull();
      expect(chatTab.result.current.warning).toBeNull();
    });
  });
});
