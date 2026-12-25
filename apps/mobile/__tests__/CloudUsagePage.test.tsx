/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('@/src/features/billing/nativePurchaseAvailability', () => ({
  NATIVE_PURCHASES_AVAILABLE: true,
}));
import React from 'react';
import { getBillingPlanPricing, managedUsageBucketLabel } from '@agiworkforce/types';
import { lightColors } from '../src/ui/theme/tokens';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert, StyleSheet } from 'react-native';

const mockPush = jest.fn();
const mockAuthState = {
  isClerkLoaded: true,
  isClerkSignedIn: true,
  clerkUserId: 'user-a' as string | null,
};
let mockAccountOwner = 'user-a';
let mockAccountEpoch = 1;

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@/src/ui/theme', () => {
  const actual = jest.requireActual('@/src/ui/theme/tokens');
  return {
    ...actual,
    useThemeColors: () => actual.lightColors,
  };
});

jest.mock('@/components/ui/Text', () => {
  const RN = require('react-native');
  const Text = (props: Record<string, unknown>) => <RN.Text {...props} />;
  Text.displayName = 'Text';
  return { Text };
});

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  const Icon = (props: Record<string, unknown>) => <RN.View {...props} />;
  return {
    BarChart3: Icon,
    RefreshCw: Icon,
    CloudOff: Icon,
    Coins: Icon,
    Info: Icon,
  };
});

jest.mock('@/src/features/settings/Common', () => {
  const RN = require('react-native');
  return {
    SettingsScreenShell: ({ children }: { children: React.ReactNode }) => (
      <RN.View>{children}</RN.View>
    ),
    SettingsInfo: () => <RN.View />,
    SettingsGroup: ({ children }: { children: React.ReactNode }) => <RN.View>{children}</RN.View>,
    SettingsRow: ({ label, onPress }: { label: string; onPress?: () => void }) => (
      <RN.Pressable accessibilityLabel={label} onPress={onPress}>
        <RN.Text>{label}</RN.Text>
      </RN.Pressable>
    ),
    CloudSyncBlockedBanner: ({ onSwitchToCloud }: { onSwitchToCloud: () => void }) => (
      <RN.Pressable accessibilityLabel="Switch to AGI Cloud" onPress={onSwitchToCloud}>
        <RN.Text>Chat is set to Local Mode</RN.Text>
      </RN.Pressable>
    ),
    CloudAccountRequired: ({
      isLoading,
      onSignIn,
    }: {
      isLoading: boolean;
      onSignIn: () => void;
    }) =>
      isLoading ? (
        <RN.Text>Checking AGI Cloud account…</RN.Text>
      ) : (
        <RN.Pressable accessibilityLabel="Sign in to AGI Cloud" onPress={onSignIn}>
          <RN.Text>Sign in to AGI Cloud</RN.Text>
        </RN.Pressable>
      ),
  };
});

const mockFetchUsageSnapshot = jest.fn();
const mockApplyLimitReset = jest.fn();
const mockFetchUsageHistory = jest.fn(() => new Promise(() => undefined));
const mockFetchUsageAllowances = jest.fn(() => new Promise(() => undefined));
jest.mock('@/services/usage', () => ({
  applyLimitReset: (...args: unknown[]) => mockApplyLimitReset(...args),
  enforcesUsageWindow: jest.requireActual('@/services/usage').enforcesUsageWindow,
  fetchUsageSnapshot: (...args: unknown[]) => mockFetchUsageSnapshot(...args),
  fetchUsageAllowances: () => mockFetchUsageAllowances(),
  fetchUsageHistory: (...args: unknown[]) => mockFetchUsageHistory(...args),
  fetchUsageOverage: () => new Promise(() => undefined),
  saveUsageOverage: jest.fn(),
}));

const mockFetchIapCatalog = jest.fn();
jest.mock('@/src/features/billing/mobileIapService', () => ({
  fetchMobileIapCatalog: (...args: unknown[]) => mockFetchIapCatalog(...args),
}));

jest.mock('@/src/features/auth/store', () => ({
  useAuthStore: (selector: (s: typeof mockAuthState) => unknown) => selector(mockAuthState),
}));

jest.mock('@/src/features/auth/services/cloudAccountSession', () => ({
  captureCloudAccountEpoch: () => ({ ownerId: mockAccountOwner, epoch: mockAccountEpoch }),
  isCloudAccountEpochCurrent: (snapshot: { ownerId: string; epoch: number }) =>
    snapshot.ownerId === mockAccountOwner && snapshot.epoch === mockAccountEpoch,
  isStaleCloudAccountOperation: () => false,
}));

import CloudUsageScreen from '../src/features/settings/cloud-usage/index';
import { useCloudUsageStore } from '../src/features/settings/cloud-usage/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';

function snap(overrides: Record<string, unknown> = {}) {
  return {
    planTier: 'premium',
    usagePercentage: 25,
    usageResetAt: '2026-08-01T00:00:00.000Z',
    hasUsageRemaining: true,
    periodStart: '2026-07-01T00:00:00.000Z',
    periodEnd: '2026-08-01T00:00:00.000Z',
    subscriptionStatus: 'active',
    sessionUsagePercentage: 0,
    sessionResetAt: null,
    weeklyUsagePercentage: 0,
    weeklyResetAt: null,
    flagshipWeeklyUsagePercentage: 0,
    flagshipWeeklyResetAt: null,
    usageWindows: null,
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

describe('Cloud Usage screen, percentage-first (Claude-style), real endpoint', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockAuthState, {
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: 'user-a',
    });
    mockAccountOwner = 'user-a';
    mockAccountEpoch = 1;
    useCloudUsageStore.getState().clear();
    useChatAppModeStore.setState({ appMode: 'cloud' });
    mockFetchIapCatalog.mockResolvedValue({ enabled: true, products: [{ kind: 'top_up' }] });
  });

  it('shows usage as a percentage, never a dollar figure, on the primary card', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(snap({ planTier: 'premium', usagePercentage: 25 }));

    const { getByText, queryByText } = render(<CloudUsageScreen />);

    await waitFor(() => {
      expect(getByText('25% used')).toBeTruthy();
    });
    expect(getByText(`${getBillingPlanPricing('premium').label} plan`)).toBeTruthy();
    expect(queryByText(/\$\d/)).toBeNull();
  });

  it('states history in requests, and in credits only where credits paid for the usage', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(snap({ planTier: 'premium', usagePercentage: 25 }));
    const row = (key: string, requests: number, credits: number) => ({
      key,
      label: null,
      requests,
      inputTokens: 0,
      outputTokens: 0,
      credits,
    });
    mockFetchUsageHistory.mockResolvedValue({
      userId: 'user-a',
      from: '2026-07-01T00:00:00.000Z',
      to: '2026-07-31T00:00:00.000Z',
      granularity: 'day',
      totals: { requests: 9, inputTokens: 0, outputTokens: 0, credits: 0 },
      periods: [{ start: '2026-07-30T00:00:00.000Z', requests: 9, credits: 0 }],
      byWorkload: [row('chat', 6, 0), row('work', 3, 2.5)],
      byModel: [],
      byProject: [],
      freshness: { asOf: '2026-07-31T00:00:00.000Z', latestActivityAt: null, unsettledRequests: 0 },
    });

    const { findAllByText, getByText, queryByText } = render(<CloudUsageScreen />);

    expect((await findAllByText('9 requests')).length).toBeGreaterThan(0);
    expect(getByText('6 requests')).toBeTruthy();
    expect(getByText('3 requests · 2.50 credits from your credits')).toBeTruthy();
    expect(queryByText(/9 requests ·/)).toBeNull();
  });

  it.each([
    [40, lightColors.teal],
    [91, lightColors.agentWarning],
    [97, lightColors.agentError],
  ])('paints the meter at %i%% with the shared urgency colour', async (percent, expected) => {
    mockFetchUsageSnapshot.mockResolvedValue(
      snap({ planTier: 'premium', usagePercentage: percent }),
    );

    const { getAllByTestId } = render(<CloudUsageScreen />);

    await waitFor(() => expect(getAllByTestId('usage-meter-fill').length).toBeGreaterThan(0));
    const fill = StyleSheet.flatten(getAllByTestId('usage-meter-fill')[0].props.style);
    expect(fill.backgroundColor).toBe(expected);
    expect(fill.width).toBe(`${percent}%`);
  });

  it('states plan usage as a percentage with its reset, never in credits (owner decision 2026-12-02)', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(
      snap({
        planTier: 'premium',
        usagePercentage: 25,
        prepaidCredits: {
          purchased: { remaining: 0, overage_enabled: false },
          bonus: null,
          purchase_expiry: null,
        },
      }),
    );

    const { getByText, getAllByTestId, queryByText } = render(<CloudUsageScreen />);

    await waitFor(() => expect(getByText('25% used')).toBeTruthy());
    expect(
      queryByText(/Included in your plan|credits? (left|this month)|\bof [\d,.]+ credits/i),
    ).toBeNull();
    expect(getByText(/^Resets /)).toBeTruthy();
    const caption = StyleSheet.flatten(getAllByTestId('usage-meter-caption')[0].props.style);
    expect(caption).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
    expect(queryByText(/Upgrade/i)).toBeNull();
  });

  it('shows purchased and bonus balances to a paid account while the store sells credits', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(
      snap({
        planTier: 'premium',
        prepaidCredits: {
          purchased: { remaining: 250, overage_enabled: false },
          bonus: { remaining: 40, next_expiry_at: null },
          purchase_expiry: null,
        },
      }),
    );

    const { getByText, queryByText } = render(<CloudUsageScreen />);

    await waitFor(() => expect(getByText('Purchased credits')).toBeTruthy());
    expect(queryByText('Included in your plan')).toBeNull();
    expect(
      getByText('Past a plan limit, bonus credits go first, soonest expiring, then purchased.'),
    ).toBeTruthy();
    expect(getByText('Bonus credits')).toBeTruthy();
    expect(getByText('Purchased credits')).toBeTruthy();
    expect(getByText('Purchased credits don’t expire.')).toBeTruthy();
  });

  it('dates the web credits that expire and says credits bought in the app do not', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(
      snap({
        planTier: 'premium',
        prepaidCredits: {
          purchased: { remaining: 250, overage_enabled: false },
          purchase_expiry: { expiring_credits: 100, next_expiry_at: '2028-01-15T00:00:00.000Z' },
          bonus: { remaining: 40, next_expiry_at: null },
        },
      }),
    );

    const { getByText } = render(<CloudUsageScreen />);

    await waitFor(() => expect(getByText(/bought on the web expire, the next on/)).toBeTruthy());
    expect(getByText(/Credits bought in the app don’t expire\.$/)).toBeTruthy();
  });

  it('keeps server diagnostics private and recovers on retry', async () => {
    mockFetchUsageSnapshot
      .mockRejectedValueOnce(new Error('private usage route at /internal/billing'))
      .mockResolvedValueOnce(snap({ usagePercentage: 12 }));

    const screen = render(<CloudUsageScreen />);
    await waitFor(() =>
      expect(
        screen.getByText('Could not load usage. Retry to see your current plan and limits.'),
      ).toBeTruthy(),
    );
    expect(screen.queryByText(/private usage route/)).toBeNull();

    fireEvent.press(screen.getByLabelText('Retry loading usage'));
    await waitFor(() => expect(screen.getByText('12% used')).toBeTruthy());
    expect(
      screen.queryByText('Could not load usage. Retry to see your current plan and limits.'),
    ).toBeNull();
  });

  it('does not render an account-A usage response after switching to account B', async () => {
    const accountAResponse = deferred<ReturnType<typeof snap>>();
    mockFetchUsageSnapshot
      .mockReturnValueOnce(accountAResponse.promise)
      .mockResolvedValueOnce(snap({ usagePercentage: 7 }));
    const screen = render(<CloudUsageScreen />);
    await waitFor(() => expect(mockFetchUsageSnapshot).toHaveBeenCalledTimes(1));

    mockAccountOwner = 'user-b';
    mockAccountEpoch = 2;
    mockAuthState.clerkUserId = 'user-b';
    screen.rerender(<CloudUsageScreen />);
    accountAResponse.resolve(snap({ usagePercentage: 99 }));

    await waitFor(() => expect(screen.getByText('7% used')).toBeTruthy());
    expect(screen.queryByText('99% used')).toBeNull();
  });

  it('never exposes an exact-dollar Details section (the retired private leak)', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(snap({ planTier: 'premium', usagePercentage: 25 }));

    const { getByText, queryByText, queryByLabelText } = render(<CloudUsageScreen />);

    await waitFor(() => {
      expect(getByText('25% used')).toBeTruthy();
    });
    expect(queryByLabelText('Show usage details')).toBeNull();
    expect(queryByText('Details')).toBeNull();
    expect(queryByText(/\$\d/)).toBeNull();
  });

  it('labels the ultra tier with its registry name instead of collapsing Max tiers', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(snap({ planTier: 'ultra', usagePercentage: 40 }));

    const { getByText } = render(<CloudUsageScreen />);

    await waitFor(() => {
      expect(getByText(`${getBillingPlanPricing('ultra').label} plan`)).toBeTruthy();
    });
  });

  it('shows a free account only the upgrade prompt and no usage meters', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(
      snap({
        planTier: 'free',
        usagePercentage: 10,
        usageResetAt: '2026-07-20T00:00:00.000Z',
        periodStart: null,
        periodEnd: null,
        subscriptionStatus: 'none',
      }),
    );

    const { getByText, getByLabelText, queryByText } = render(<CloudUsageScreen />);

    await waitFor(() => {
      expect(getByText('Upgrade for more models and features')).toBeTruthy();
    });
    expect(queryByText(managedUsageBucketLabel('period'))).toBeNull();
    expect(queryByText('10% used')).toBeNull();
    expect(queryByText('Free plan')).toBeNull();
    expect(queryByText('Weekly limits')).toBeNull();
    expect(queryByText(/\$\d/)).toBeNull();

    fireEvent.press(getByLabelText('Upgrade'));
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/cloud-billing');
    expect(queryByText('Buy credits')).toBeNull();
    expect(mockFetchIapCatalog).not.toHaveBeenCalled();
  });
});

describe('Cloud Usage screen, Buy credits row', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockAuthState, {
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: 'user-a',
    });
    mockAccountOwner = 'user-a';
    mockAccountEpoch = 1;
    useCloudUsageStore.getState().clear();
    useChatAppModeStore.setState({ appMode: 'cloud' });
    mockFetchUsageSnapshot.mockResolvedValue(snap({ planTier: 'premium' }));
  });

  it('opens the store top-up purchase when the store sells top-ups', async () => {
    mockFetchIapCatalog.mockResolvedValue({ enabled: true, products: [{ kind: 'top_up' }] });
    const { findByLabelText } = render(<CloudUsageScreen />);

    fireEvent.press(await findByLabelText('Buy credits'));
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/cloud-billing');
  });

  it.each([
    ['the catalog leaves top-ups out, as in Japan', { enabled: true, products: [] }],
    [
      'native purchases are off',
      { enabled: false, products: [{ kind: 'top_up' }], unavailableReason: 'off' },
    ],
  ])('shows no Buy credits row when %s', async (_name, catalog) => {
    mockFetchIapCatalog.mockResolvedValue(catalog);
    const { getByText, queryByText } = render(<CloudUsageScreen />);

    await waitFor(() => expect(getByText(managedUsageBucketLabel('period'))).toBeTruthy());
    await waitFor(() => expect(mockFetchIapCatalog).toHaveBeenCalled());
    expect(queryByText('Buy credits')).toBeNull();
  });

  it('shows no Buy credits row when the catalog cannot be read', async () => {
    mockFetchIapCatalog.mockRejectedValue(new Error('offline'));
    const { getByText, queryByText } = render(<CloudUsageScreen />);

    await waitFor(() => expect(getByText(managedUsageBucketLabel('period'))).toBeTruthy());
    await waitFor(() => expect(mockFetchIapCatalog).toHaveBeenCalled());
    expect(queryByText('Buy credits')).toBeNull();
  });
});

describe('Cloud Usage screen, session (rolling 5h) + weekly limits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockAuthState, {
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: 'user-a',
    });
    mockAccountOwner = 'user-a';
    mockAccountEpoch = 1;
    useChatAppModeStore.setState({ appMode: 'cloud' });
  });

  it('shows Current session and Weekly limits (All models + Flagship) for a paid tier', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(
      snap({
        planTier: 'premium',
        usagePercentage: 25,
        sessionUsagePercentage: 43,
        sessionResetAt: new Date(Date.now() + 3 * 60 * 60 * 1000 + 27 * 60 * 1000).toISOString(),
        weeklyUsagePercentage: 85,
        weeklyResetAt: '2026-07-22T18:00:00.000Z',
        flagshipWeeklyUsagePercentage: 29,
        flagshipWeeklyResetAt: '2026-07-22T18:00:00.000Z',
      }),
    );

    const { getByText } = render(<CloudUsageScreen />);

    await waitFor(() => {
      expect(getByText(managedUsageBucketLabel('session'))).toBeTruthy();
    });
    expect(getByText('43% used')).toBeTruthy();
    expect(getByText(/Resets in 3 hr/)).toBeTruthy();

    expect(getByText('Weekly limits')).toBeTruthy();
    expect(getByText(managedUsageBucketLabel('weekly'))).toBeTruthy();
    expect(getByText(managedUsageBucketLabel('weeklyFlagship'))).toBeTruthy();
    expect(getByText('85% used')).toBeTruthy();
    expect(getByText('29% used')).toBeTruthy();
  });

  it('captions every meter with a reset countdown rather than a weekday', async () => {
    const inSeventeenHours = new Date(
      Date.now() + 17 * 60 * 60 * 1000 + 21 * 60 * 1000 + 30 * 1000,
    ).toISOString();
    mockFetchUsageSnapshot.mockResolvedValue(
      snap({
        planTier: 'premium',
        usagePercentage: 25,
        sessionUsagePercentage: 2,
        sessionResetAt: new Date(
          Date.now() + 3 * 60 * 60 * 1000 + 51 * 60 * 1000 + 30 * 1000,
        ).toISOString(),
        weeklyUsagePercentage: 83,
        weeklyResetAt: inSeventeenHours,
        flagshipWeeklyUsagePercentage: 100,
        flagshipWeeklyResetAt: inSeventeenHours,
      }),
    );

    const { getByText, getAllByText } = render(<CloudUsageScreen />);

    await waitFor(() => {
      expect(getByText('Weekly limits')).toBeTruthy();
    });
    expect(getByText('Resets in 3 hr 51 min')).toBeTruthy();
    expect(getAllByText('Resets in 17 hr 21 min')).toHaveLength(2);
  });

  it('keeps the weekly limit the plan enforces on screen after a week with no use', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(
      snap({ planTier: 'enterprise', usageWindows: ['session', 'weekly'], weeklyResetAt: null }),
    );

    const { getByText, queryByText } = render(<CloudUsageScreen />);

    await waitFor(() => expect(getByText('Weekly limits')).toBeTruthy());
    expect(getByText(managedUsageBucketLabel('weekly'))).toBeTruthy();
    expect(queryByText(managedUsageBucketLabel('weeklyFlagship'))).toBeNull();
  });

  it('reloads the month, storage and history cards on Refresh, not only the meters', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(snap({ planTier: 'premium' }));
    const { getByLabelText } = render(<CloudUsageScreen />);
    await waitFor(() => expect(mockFetchUsageHistory).toHaveBeenCalledTimes(1));
    expect(mockFetchUsageAllowances).toHaveBeenCalledTimes(1);

    fireEvent.press(getByLabelText('Refresh usage'));

    await waitFor(() => expect(mockFetchUsageHistory).toHaveBeenCalledTimes(2));
    expect(mockFetchUsageAllowances).toHaveBeenCalledTimes(2);
    expect(mockFetchUsageSnapshot).toHaveBeenCalledTimes(2);
  });

  it('hides Current session and Weekly limits when their windows are inactive', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(
      snap({
        planTier: 'premium',
        usagePercentage: 0,
        periodStart: null,
        periodEnd: null,
        subscriptionStatus: 'none',
      }),
    );

    const { getByText, queryByText } = render(<CloudUsageScreen />);

    await waitFor(() => {
      expect(getByText(managedUsageBucketLabel('period'))).toBeTruthy();
    });
    expect(queryByText(managedUsageBucketLabel('session'))).toBeNull();
    expect(queryByText('Weekly limits')).toBeNull();
  });
});

describe('Cloud Usage screen, blocked by Local Mode', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockAuthState, {
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: 'user-a',
    });
    mockAccountOwner = 'user-a';
    mockAccountEpoch = 1;
    useChatAppModeStore.setState({ appMode: 'local' });
  });

  it('shows the Local Mode banner instead of fetching, and never calls fetchUsageSnapshot', async () => {
    const { getByText, queryByText } = render(<CloudUsageScreen />);

    await waitFor(() => {
      expect(getByText('Chat is set to Local Mode')).toBeTruthy();
    });
    expect(mockFetchUsageSnapshot).not.toHaveBeenCalled();
    expect(queryByText('% used')).toBeNull();
  });

  it('fetches usage as soon as the user switches to Cloud mode via the banner', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(snap({ planTier: 'premium', usagePercentage: 25 }));

    const { getByText, getByLabelText, queryByText } = render(<CloudUsageScreen />);

    await waitFor(() => {
      expect(getByText('Chat is set to Local Mode')).toBeTruthy();
    });
    expect(mockFetchUsageSnapshot).not.toHaveBeenCalled();

    fireEvent.press(getByLabelText('Switch to AGI Cloud'));

    await waitFor(() => {
      expect(getByText('25% used')).toBeTruthy();
    });
    expect(queryByText('Chat is set to Local Mode')).toBeNull();
    expect(mockFetchUsageSnapshot).toHaveBeenCalledTimes(1);
  });
});

describe('Cloud Usage screen, signed-out gate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockAuthState, {
      isClerkLoaded: true,
      isClerkSignedIn: false,
      clerkUserId: null,
    });
    useChatAppModeStore.setState({ appMode: 'cloud' });
  });

  it('does not fetch usage and routes the explicit CTA to sign-in', () => {
    const { getByLabelText, queryByText } = render(<CloudUsageScreen />);

    expect(getByLabelText('Sign in to AGI Cloud')).toBeTruthy();
    expect(queryByText('% used')).toBeNull();
    expect(mockFetchUsageSnapshot).not.toHaveBeenCalled();
    fireEvent.press(getByLabelText('Sign in to AGI Cloud'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-usage' },
    });
  });
});

describe('Cloud Usage screen, resets and limit uplifts', () => {
  const GRANT = '6f1c2a54-1b8a-4c3e-9d0f-2a7b8c9d0e1f';

  function promotions(over: Record<string, unknown> = {}) {
    return {
      resets: {
        available: 1,
        grants: [{ grant_id: GRANT, expires_at: '2026-11-20T00:00:00.000Z' }],
        can_apply: true,
        last_applied_at: null,
        ...over,
      },
      uplifts: [
        {
          promotion_id: 'code-week',
          percent: 50,
          windows: ['weekly'],
          workloads: ['code'],
          ends_at: '2026-10-31T12:00:00.000Z',
        },
      ],
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockAuthState, {
      isClerkLoaded: true,
      isClerkSignedIn: true,
      clerkUserId: 'user-a',
    });
    mockAccountOwner = 'user-a';
    mockAccountEpoch = 1;
    useCloudUsageStore.getState().clear();
    useChatAppModeStore.setState({ appMode: 'cloud' });
  });

  it('shows no resets card while promotions are switched off', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(snap({ limitPromotions: null }));
    const { findByText, queryByText } = render(<CloudUsageScreen />);
    await findByText(/% used/);
    expect(queryByText('Resets')).toBeNull();
  });

  it('uses a reset only after the confirmation and reloads usage', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(snap({ limitPromotions: promotions() }));
    mockApplyLimitReset.mockResolvedValue(undefined);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { findByText, getByText, getByTestId } = render(<CloudUsageScreen />);

    expect(await findByText('1 reset available')).toBeTruthy();
    expect(getByTestId('usage-uplift').props.children).toMatch(
      /^Weekly limit \+50% for AGI Code until /,
    );
    fireEvent.press(getByText('Use reset'));
    expect(mockApplyLimitReset).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(
      'Use your reset?',
      expect.stringMatching(/cannot be undone/),
      expect.any(Array),
    );

    const buttons = alert.mock.calls[0]![2] as { text: string; onPress?: () => void }[];
    buttons.find((button) => button.text === 'Use reset')!.onPress!();
    await waitFor(() => expect(mockApplyLimitReset).toHaveBeenCalledWith(GRANT));
    await waitFor(() => expect(mockFetchUsageSnapshot).toHaveBeenCalledTimes(2));
    alert.mockRestore();
  });

  it('says there is no reset and offers nothing to press', async () => {
    mockFetchUsageSnapshot.mockResolvedValue(
      snap({ limitPromotions: promotions({ available: 0, grants: [], can_apply: false }) }),
    );
    const { findByText, queryByText } = render(<CloudUsageScreen />);
    expect(await findByText('No resets right now')).toBeTruthy();
    expect(queryByText('Use reset')).toBeNull();
  });
});
