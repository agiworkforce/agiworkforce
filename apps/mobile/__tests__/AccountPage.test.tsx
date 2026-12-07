/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import type { AgeGateStatus } from '../src/features/auth/services/ageGate';

const mockPush = jest.fn();
const mockSetProfileImage = jest.fn(async () => ({
  id: 'img_1',
  publicUrl: 'https://img.clerk.example/updated.jpg',
}));
const mockLaunchImageLibraryAsync = jest.fn();
let mockAgeStatus: AgeGateStatus = 'required';

jest.mock('@/stores/connectionStore', () => ({
  useConnectionStore: (selector: (state: { status: string }) => unknown) =>
    selector({ status: 'disconnected' }),
}));

const mockClerkState: {
  user: null | {
    id?: string;
    imageUrl?: string | null;
    fullName?: string | null;
    firstName?: string | null;
    username?: string | null;
    primaryEmailAddress?: { emailAddress: string } | null;
    setProfileImage?: typeof mockSetProfileImage;
  };
  isLoaded: boolean;
} = { user: null, isLoaded: true };

jest.mock('@clerk/expo', () => ({
  useUser: () => mockClerkState,
}));

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...args: unknown[]) => mockLaunchImageLibraryAsync(...args),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    navigate: jest.fn(),
    canGoBack: jest.fn(() => true),
    back: jest.fn(),
  }),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '2.1.0', ios: { buildNumber: '42' } } },
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: unknown }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  const factory = (name: string) => {
    const Icon = (props: Record<string, unknown>) => <RN.View {...props} testID={`icon-${name}`} />;
    Icon.displayName = `Icon(${name})`;
    return Icon;
  };
  const cache = new Map<string, unknown>();
  return new Proxy(
    {},
    {
      get: (_target, name: string) => {
        if (name === '__esModule') return true;
        if (!cache.has(name)) cache.set(name, factory(name));
        return cache.get(name);
      },
    },
  );
});

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb: () => void) => cb()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
  storage: { getString: jest.fn(), set: jest.fn(), delete: jest.fn() },
}));

jest.mock('../src/features/auth/services/ageGate', () => ({
  ...jest.requireActual('../src/features/auth/services/ageGate'),
  ageGateStatus: () => mockAgeStatus,
}));

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => null),
  getAuthHeaders: jest.fn(async () => ({})),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
  getCurrentUser: jest.fn(async () => null),
  getCurrentUserId: jest.fn(async () => null),
}));

import AccountScreen from '../app/(app)/settings/account';
import { useAuthStore } from '../src/features/auth/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useTierStore } from '../src/features/billing/store';
import { useWaitlistStore } from '../src/features/waitlist/store';
import { SUBSCRIPTION_SCREEN_TITLE as PLAN_ROW } from '../src/features/settings/screenTitles';

function signIn() {
  useChatAppModeStore.setState({ appMode: 'cloud' });
  useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: true, clerkUserId: 'user-1' });
  useWaitlistStore.setState({ cloudUnlocked: true });
  mockClerkState.user = {
    id: 'user-1',
    imageUrl: null,
    fullName: 'Ada Lovelace',
    firstName: 'Ada',
    username: null,
    primaryEmailAddress: { emailAddress: 'ada@example.com' },
    setProfileImage: mockSetProfileImage,
  };
  mockClerkState.isLoaded = true;
}

const labels = (screen: ReturnType<typeof render>) =>
  screen
    .getAllByRole('button')
    .map((node) => node.props.accessibilityLabel)
    .filter((label): label is string => typeof label === 'string');

describe('Account page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAgeStatus = 'required';
    mockClerkState.user = null;
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
    useTierStore.setState({
      tier: 'free',
      billingTier: 'free',
      billingStatus: 'none',
      isRefreshing: false,
      lastRefreshedAt: '2026-11-11T00:00:00.000Z',
    } as never);
  });

  it('shows the photo and name, then Account details, the plan, Usage, Age and Workspace in that order', () => {
    signIn();
    const screen = render(<AccountScreen />);

    expect(screen.getByTestId('settings-profile-avatar')).toBeTruthy();
    expect(screen.getByText('Ada Lovelace')).toBeTruthy();
    expect(
      labels(screen).filter((label) => label !== 'Edit profile' && label !== 'Go back'),
    ).toEqual([
      'Change profile photo',
      'Account details. ada@example.com',
      `${PLAN_ROW}. Free`,
      'Usage',
      'Age. Not set',
      'Workspace',
    ]);
  });

  it('opens each row at the screen the Settings home row used to open', () => {
    signIn();
    const screen = render(<AccountScreen />);

    for (const [label, route] of [
      ['Account details. ada@example.com', '/(app)/settings/cloud-account'],
      [`${PLAN_ROW}. Free`, '/(app)/settings/cloud-billing'],
      ['Usage', '/(app)/settings/cloud-usage'],
      ['Age. Not set', '/(app)/settings/age'],
      ['Workspace', '/(app)/settings/workspace'],
    ] as const) {
      mockPush.mockClear();
      fireEvent.press(screen.getByLabelText(label));
      expect(mockPush).toHaveBeenCalledWith(route);
    }
  });

  it('opens the profile from the name card', () => {
    signIn();
    const screen = render(<AccountScreen />);

    fireEvent.press(screen.getByLabelText('Edit profile'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/profile');
  });

  it('puts Age right after Usage and says what is on record', () => {
    signIn();
    mockAgeStatus = 'confirmed';
    const screen = render(<AccountScreen />);

    const order = labels(screen);
    expect(order.indexOf('Age. 18 or older')).toBe(order.indexOf('Usage') + 1);
  });

  it('always offers the workspace screen rather than gating it on a local plan guess', () => {
    signIn();
    const free = render(<AccountScreen />);
    expect(free.getByLabelText('Workspace')).toBeTruthy();
    free.unmount();

    useTierStore.setState({ tier: 'team', billingTier: 'team', billingStatus: 'active' } as never);
    expect(render(<AccountScreen />).getByLabelText('Workspace')).toBeTruthy();
  });

  it('shows a spinner in place of the plan value until the first plan refresh lands', () => {
    signIn();
    useTierStore.setState({ isRefreshing: true, lastRefreshedAt: null } as never);
    const loading = render(<AccountScreen />);

    expect(loading.getByTestId(`settings-row-loading-${PLAN_ROW}`)).toBeTruthy();
    expect(loading.getByLabelText(PLAN_ROW).props.accessibilityState).toMatchObject({ busy: true });
    loading.unmount();

    useTierStore.setState({
      isRefreshing: false,
      lastRefreshedAt: '2026-10-22T00:00:00.000Z',
    } as never);
    const loaded = render(<AccountScreen />);

    expect(loaded.queryByTestId(`settings-row-loading-${PLAN_ROW}`)).toBeNull();
    expect(loaded.getByLabelText(new RegExp(`^${PLAN_ROW}\\. `))).toBeTruthy();
  });

  it('never names a plan the account was not confirmed to hold', () => {
    signIn();
    useTierStore.setState({ isRefreshing: false, lastRefreshedAt: null } as never);
    const unconfirmed = render(<AccountScreen />);

    expect(unconfirmed.getByLabelText(`${PLAN_ROW}. Not confirmed`)).toBeTruthy();
    expect(unconfirmed.queryByLabelText(`${PLAN_ROW}. Free`)).toBeNull();
  });

  it('asks a signed-out visitor to sign in and returns to this page afterwards', () => {
    const screen = render(<AccountScreen />);

    expect(screen.queryByLabelText(/^Workspace/)).toBeNull();
    fireEvent.press(screen.getByLabelText('Sign in to AGI Cloud'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-settings-account' },
    });
  });

  it('waits while the sign-in state loads instead of offering a sign-in', () => {
    useAuthStore.setState({ isClerkLoaded: false, isClerkSignedIn: false });
    const screen = render(<AccountScreen />);

    expect(screen.queryByLabelText('Sign in to AGI Cloud')).toBeNull();
    expect(screen.getByText('Checking AGI Cloud account…')).toBeTruthy();
  });
});
