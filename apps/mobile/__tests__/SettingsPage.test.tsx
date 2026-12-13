import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { Alert, ScrollView } from 'react-native';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockNavigate = jest.fn();
const mockBack = jest.fn();
const mockCanGoBack = jest.fn<boolean, []>();
let mockRemoteStatus = 'disconnected';
let mockRemoteDesktopName: string | null = null;
const mockClerkState: {
  user: null | {
    fullName?: string | null;
    firstName?: string | null;
    username?: string | null;
    primaryEmailAddress?: { emailAddress: string } | null;
  };
} = { user: null };

jest.mock('@clerk/expo', () => ({
  useUser: () => mockClerkState,
}));

jest.mock('@/lib/v1FeatureFlags', () => {
  const actual = jest.requireActual('@/lib/v1FeatureFlags');
  return { FEATURES: { ...actual.FEATURES } };
});

jest.mock('@/stores/connectionStore', () => ({
  useConnectionStore: (
    selector: (state: { status: string; desktopName: string | null }) => unknown,
  ) => selector({ status: mockRemoteStatus, desktopName: mockRemoteDesktopName }),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    navigate: mockNavigate,
    canGoBack: mockCanGoBack,
    back: mockBack,
  }),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: {
      version: '2.1.0',
      ios: { buildNumber: '42' },
    },
  },
}));

jest.mock('react-native-safe-area-context', () => {
  return {
    SafeAreaView: ({ children }: { children: unknown }) => children,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

jest.mock('lucide-react-native', () => {
  const icons: Record<string, jest.Mock> = {};
  return new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === '__esModule') return true;
        icons[String(name)] ??= jest.fn().mockReturnValue(null);
        return icons[String(name)];
      },
    },
  );
});

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb) => cb()),
  rehydrateWhenMmkvReady: jest.fn((store, _name) => {
    if (store?.persist?.rehydrate) store.persist.rehydrate();
  }),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => null),
  getAuthHeaders: jest.fn(async () => ({})),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
  getCurrentUser: jest.fn(async () => null),
  getCurrentUserId: jest.fn(async () => null),
}));

import SettingsTabScreen from '../app/(app)/settings/index';
import { useSettingsStore } from '../stores/settingsStore';
import { useWaitlistStore } from '../src/features/waitlist/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useTierStore } from '../src/features/billing/store';
import { useAuthStore } from '../src/features/auth/store';
import { SUBSCRIPTION_SCREEN_TITLE as PLAN_ROW } from '../src/features/settings/screenTitles';
import {
  CLOUD_CHAT_POST_AUTH_INTENT,
  POST_AUTH_INTENT_PARAM,
} from '../src/features/auth/services/postAuthIntent';

const setRemoteFeatures = (enabled: boolean) => {
  const { FEATURES } = jest.requireMock('@/lib/v1FeatureFlags');
  FEATURES.companion = enabled;
  FEATURES.dispatch = enabled;
};

describe('Settings page', () => {
  afterEach(() => {
    setRemoteFeatures(false);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockCanGoBack.mockReturnValue(true);
    mockClerkState.user = null;
    useSettingsStore.setState({ themeMode: 'system', accentColor: 'neutral' });
    useChatAppModeStore.setState({ appMode: 'local' });
    useAuthStore.setState({ isClerkLoaded: true, isClerkSignedIn: false });
    mockRemoteStatus = 'disconnected';
    mockRemoteDesktopName = null;
    useTierStore.setState({
      tier: 'free',
      billingTier: 'free',
      billingStatus: 'none',
      grantedCapabilities: [],
      isRefreshing: false,
      lastRefreshedAt: null,
    } as never);
    useWaitlistStore.setState({
      joined: false,
      email: undefined,
      country: undefined,
      rank: undefined,
      joinedAt: undefined,
      cloudUnlocked: false,
      inviteId: undefined,
      inviteCode: undefined,
      cloudUnlockedAt: undefined,
    });
  });

  it('renders the new settings information architecture', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByText, getAllByText, queryByText } = render(<SettingsTabScreen />);

    expect(getByText('Settings')).toBeTruthy();
    expect(getByText('Device')).toBeTruthy();
    expect(getByText('Assistant')).toBeTruthy();
    expect(getAllByText('Cloud').length).toBeGreaterThan(0);
    expect(getByText('Personalization')).toBeTruthy();
    expect(getByText('Memory')).toBeTruthy();
    expect(getByText('Appearance')).toBeTruthy();
    expect(getByText('Accent color')).toBeTruthy();
    expect(getByText('General')).toBeTruthy();
    expect(getByText('Capabilities')).toBeTruthy();
    expect(getByText('Safety & security')).toBeTruthy();
    expect(getByText('Data controls')).toBeTruthy();
    expect(getByText('Age')).toBeTruthy();
    expect(queryByText('Parental Controls')).toBeNull();
    expect(getByText('Shared Links')).toBeTruthy();
    expect(getByText('Security and login')).toBeTruthy();
    expect(queryByText('Account Security')).toBeNull();
    expect(getByText('Device Integrations')).toBeTruthy();
    expect(queryByText('Remote control')).toBeNull();
    expect(queryByText('Connections')).toBeNull();
    expect(getByText('Storage')).toBeTruthy();
    expect(queryByText(/byok/i)).toBeNull();
  });

  it('keeps each row label at its own width so a long value truncates instead of hiding it', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const screen = render(<SettingsTabScreen />);
    const label = screen.getByTestId('settings-row-label-account-email');

    expect(label).toHaveStyle({ flexGrow: 1, flexShrink: 0 });
    expect(label).not.toHaveStyle({ flex: 1 });
  });

  it('lists no Remote control section and no Connections row while version 1 ships with Remote hidden', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const screen = render(<SettingsTabScreen />);

    expect(screen.queryByText('Remote control')).toBeNull();
    expect(screen.queryByLabelText(/^Connections/)).toBeNull();
    expect(screen.getByText('Device Integrations')).toBeTruthy();
  });

  it('keeps Remote control out of Settings in Local', () => {
    setRemoteFeatures(true);
    const screen = render(<SettingsTabScreen />);

    expect(screen.queryByText('Remote control')).toBeNull();
    expect(screen.queryByText('Connections')).toBeNull();
    expect(screen.getByText('Device')).toBeTruthy();
  });

  it('opens Remote control from Settings in Cloud and names the paired computer', () => {
    setRemoteFeatures(true);
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const screen = render(<SettingsTabScreen />);

    expect(screen.getByLabelText('Connections. Not paired')).toBeTruthy();
    mockRemoteStatus = 'connected';
    mockRemoteDesktopName = 'Studio Mac';
    screen.rerender(<SettingsTabScreen />);
    expect(screen.getByLabelText('Connections. Studio Mac')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Connections. Studio Mac'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/remote-control');
  });

  it('opens Storage from Settings with a return path to the same screen', () => {
    const screen = render(<SettingsTabScreen />);

    fireEvent.press(screen.getByLabelText('Storage'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(app)/settings/storage',
      params: { returnTo: '/(app)/settings' },
    });
  });

  it('does not duplicate the Skills catalog or expose an unbuilt Plugins setting', () => {
    const { queryByText } = render(<SettingsTabScreen />);
    expect(queryByText('Skills')).toBeNull();
    expect(queryByText('Plugins')).toBeNull();
    expect(queryByText('Restore purchases')).toBeNull();
  });

  it('does not use local personalization as the Cloud settings identity', () => {
    useSettingsStore.setState({
      personalization: {
        fullName: 'Siddhartha Local',
        nickname: 'Sid',
        occupation: 'Founder',
        instructions: '',
        warmth: 50,
        enthusiasm: 50,
        headersLists: 50,
        emoji: 50,
      },
    });
    useChatAppModeStore.setState({ appMode: 'cloud' });

    const { getAllByLabelText, getByText, queryByText } = render(<SettingsTabScreen />);

    expect(getByText('AGI Cloud')).toBeTruthy();
    expect(getByText('Sign in required')).toBeTruthy();
    expect(queryByText('Sid')).toBeNull();
    expect(queryByText('Founder')).toBeNull();
    expect(getAllByLabelText(/^Personalization/)).toHaveLength(1);
    expect(getAllByLabelText(/^Memory/)).toHaveLength(1);
  });

  it('shows Clerk name/email on the first Cloud render without waiting for a reload', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    mockClerkState.user = {
      fullName: 'Ada Lovelace',
      firstName: 'Ada',
      primaryEmailAddress: { emailAddress: 'ada@example.com' },
    };

    const { getAllByText, getByText } = render(<SettingsTabScreen />);

    expect(getByText('Ada Lovelace')).toBeTruthy();
    expect(getAllByText('ada@example.com').length).toBeGreaterThan(0);
    expect(getByText('Log out')).toBeTruthy();
  });

  it('keeps Log Out reachable when Clerk holds a session that AGI Cloud could not verify', () => {
    useAuthStore.setState({ isClerkSignedIn: false });
    mockClerkState.user = { primaryEmailAddress: { emailAddress: 'ada@example.com' } };
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

    const { getByText } = render(<SettingsTabScreen />);
    fireEvent.press(getByText('Log out'));

    expect(alertSpy).toHaveBeenCalledWith(
      'Log out',
      'Log out of ada@example.com on this device?',
      expect.any(Array),
    );
    alertSpy.mockRestore();
  });

  it('always offers the workspace screen rather than gating it on a local plan guess', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    useTierStore.setState({
      tier: 'free',
      billingTier: 'free',
      billingStatus: 'none',
    } as never);

    const freeAccount = render(<SettingsTabScreen />);
    expect(freeAccount.getByText('Workspace')).toBeTruthy();
    freeAccount.unmount();

    useTierStore.setState({
      tier: 'team',
      billingTier: 'team',
      billingStatus: 'active',
    } as never);

    const teamAccount = render(<SettingsTabScreen />);
    expect(teamAccount.getByText('Workspace')).toBeTruthy();
  });

  it('draws the account state in one style across the five Account rows that need an account', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByLabelText } = render(<SettingsTabScreen />);

    for (const label of ['Account', 'Security and login', PLAN_ROW, 'Shared Links', 'Workspace']) {
      expect(getByLabelText(`${label}. Sign in`)).toBeTruthy();
    }
  });

  it('shows cloud rows as sign-in-gated instead of live account controls', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByText, getAllByText, queryByText } = render(<SettingsTabScreen />);

    expect(getAllByText('Cloud').length).toBeGreaterThan(0);
    expect(getByText(PLAN_ROW)).toBeTruthy();
    expect(getByText('Connectors')).toBeTruthy();
    expect(getAllByText('Sign in').length).toBeGreaterThan(0);
    expect(queryByText('Log out')).toBeNull();
    expect(queryByText('Billing')).toBeNull();
  });

  it('shows cloud rows without a tag once signed in, under the Cloud section title', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    const { getByLabelText, queryByLabelText, queryByText } = render(<SettingsTabScreen />);

    expect(getByLabelText('Connectors')).toBeTruthy();
    expect(queryByLabelText('Connectors. Cloud')).toBeNull();
    expect(queryByText('Sign in')).toBeNull();
  });

  it('does not route to sign-in again after cloud access is unlocked', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Connectors'));

    expect(mockPush).not.toHaveBeenCalledWith('/(auth)/login');
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('reaches Personalization and Memory once each, with no Local or Cloud duplicate', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Personalization'));
    fireEvent.press(getByLabelText('Memory'));
    fireEvent.press(getByLabelText('Security and login'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/personalization');
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/memory');
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/account-security');
  });

  it('reaches the scope-agnostic Data Controls screen from a single unduplicated row', () => {
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    const { getAllByLabelText, getByLabelText } = render(<SettingsTabScreen />);

    expect(getAllByLabelText(/^Data controls/)).toHaveLength(1);
    fireEvent.press(getByLabelText('Data controls'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/data-controls');
  });

  it('routes a signed-out cloud row tap to sign-in (public alpha, no invite/waitlist gate)', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Reflect. Sign in'));
    fireEvent.press(getByLabelText('Shared Links. Sign in'));

    expect(mockPush).toHaveBeenNthCalledWith(1, {
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-reflect' },
    });
    expect(mockPush).toHaveBeenNthCalledWith(2, {
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-shared-links' },
    });
  });

  it('opens the existing Shared Links and Device Integrations screens from Settings', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Shared Links'));
    fireEvent.press(getByLabelText('Device Integrations'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/shared-links');
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/integrations');
  });

  it('routes every signed-out subscription surface to sign-in instead of account data', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByLabelText, queryAllByLabelText } = render(<SettingsTabScreen />);

    expect(queryAllByLabelText(/^Billing/)).toHaveLength(0);

    fireEvent.press(getByLabelText(`${PLAN_ROW}. Sign in`));
    fireEvent.press(getByLabelText('Usage. Sign in'));
    fireEvent.press(getByLabelText('Connectors. Sign in'));

    expect(mockPush).toHaveBeenCalledTimes(3);
    expect(mockPush).toHaveBeenNthCalledWith(1, {
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-billing' },
    });
    expect(mockPush).toHaveBeenNthCalledWith(2, {
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-usage' },
    });
    expect(mockPush).toHaveBeenNthCalledWith(3, {
      pathname: '/(auth)/login',
      params: { postAuthIntent: 'cloud-connectors' },
    });
  });

  it('navigates to real local settings routes', () => {
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Appearance. System'));
    fireEvent.press(getByLabelText('Capabilities'));
    fireEvent.press(getByLabelText('Data controls'));
    fireEvent.press(getByLabelText('Quick Access'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/widget-setup');
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/appearance');
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/capabilities');
    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/data-controls');
  });

  it('closes settings back to the screen it was opened from', () => {
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Close settings'));

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('closes to the chat tab only when there is no history to pop', () => {
    mockCanGoBack.mockReturnValue(false);
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Close settings'));

    expect(mockNavigate).toHaveBeenCalledWith('/(app)/(tabs)/chat');
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('keeps the close control outside the scrolling list so it cannot scroll away', () => {
    const { getByLabelText } = render(<SettingsTabScreen />);

    const hostAncestors = (node: ReturnType<typeof getByLabelText>) => {
      const types: string[] = [];
      for (let current = node.parent; current; current = current.parent) {
        if (typeof current.type === 'string') types.push(current.type);
      }
      return types;
    };

    expect(hostAncestors(getByLabelText('Appearance. System'))).toContain('RCTScrollView');
    expect(hostAncestors(getByLabelText('Close settings'))).not.toContain('RCTScrollView');
  });

  it('centres the Settings title in semibold as a header', () => {
    const { getByRole } = render(<SettingsTabScreen />);

    const title = getByRole('header', { name: 'Settings' });
    const style = Object.assign({}, ...[title.props.style].flat(Infinity).filter(Boolean));
    expect(style).toMatchObject({ textAlign: 'center', fontWeight: '600' });
  });

  it('keeps the native scroll indicator on the list', () => {
    const { UNSAFE_getByType } = render(<SettingsTabScreen />);

    expect(UNSAFE_getByType(ScrollView).props.showsVerticalScrollIndicator).not.toBe(false);
  });

  it('opens Permissions from the root list', () => {
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Permissions'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/settings/permissions');
  });

  it('gives Privacy, Security and login, and Safety & Security icons of their own', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const { getByLabelText } = render(<SettingsTabScreen />);
    const lucide = jest.requireMock('lucide-react-native');
    const usesIcon = (label: string, icon: unknown) =>
      getByLabelText(label).findAll((node) => node.type === icon).length > 0;

    expect(usesIcon('Security and login. Sign in', lucide.KeyRound)).toBe(true);
    expect(usesIcon('Safety & security', lucide.ShieldCheck)).toBe(true);
    expect(usesIcon('Privacy', lucide.LockKeyhole)).toBe(true);
    expect(usesIcon('Privacy', lucide.KeyRound)).toBe(false);
  });

  it('hints where a navigational row goes and what Log Out does', () => {
    mockClerkState.user = { primaryEmailAddress: { emailAddress: 'ada@example.com' } };
    const { getByLabelText } = render(<SettingsTabScreen />);

    expect(getByLabelText('Appearance. System').props.accessibilityHint).toBe('Opens Appearance');
    expect(getByLabelText('Log out').props.accessibilityHint).toBe('Signs you out on this device');
  });

  it('shows a spinner in place of the plan row value until the first plan refresh lands', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    useTierStore.setState({ isRefreshing: true, lastRefreshedAt: null } as never);
    const loading = render(<SettingsTabScreen />);

    expect(loading.getByTestId('settings-row-loading-account-subscription')).toBeTruthy();
    expect(loading.getByLabelText(PLAN_ROW).props.accessibilityState).toMatchObject({
      busy: true,
    });
    loading.unmount();

    useTierStore.setState({
      isRefreshing: false,
      lastRefreshedAt: '2026-10-22T00:00:00.000Z',
    } as never);
    const loaded = render(<SettingsTabScreen />);

    expect(loaded.queryByTestId('settings-row-loading-account-subscription')).toBeNull();
    expect(loaded.getByLabelText(new RegExp(`^${PLAN_ROW}\\. `))).toBeTruthy();
  });

  it('never names a plan the account was not confirmed to hold', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    useTierStore.setState({ isRefreshing: false, lastRefreshedAt: null } as never);
    const unconfirmed = render(<SettingsTabScreen />);

    expect(unconfirmed.getByLabelText(`${PLAN_ROW}. Not confirmed`)).toBeTruthy();
    expect(unconfirmed.queryByLabelText(`${PLAN_ROW}. Free`)).toBeNull();
    unconfirmed.unmount();

    useTierStore.setState({ lastRefreshedAt: '2026-11-11T00:00:00.000Z' } as never);
    const confirmed = render(<SettingsTabScreen />);

    expect(confirmed.getByLabelText(`${PLAN_ROW}. Free`)).toBeTruthy();
  });

  it('renders version in About row', () => {
    const { getByText } = render(<SettingsTabScreen />);
    expect(getByText('v2.1.0')).toBeTruthy();
  });

  it('lists only this device in Local and adds the account in Cloud', () => {
    const local = render(<SettingsTabScreen />);

    expect(local.getByText('Device')).toBeTruthy();
    expect(local.getByText('Assistant')).toBeTruthy();
    expect(local.getByText('Support')).toBeTruthy();
    expect(local.queryByText('Account')).toBeNull();
    expect(local.queryByText(PLAN_ROW)).toBeNull();
    expect(local.queryByText('Connectors')).toBeNull();
    expect(local.queryByText('Customize')).toBeNull();
    local.unmount();

    useChatAppModeStore.setState({ appMode: 'cloud' });
    const cloud = render(<SettingsTabScreen />);

    expect(cloud.getByText('Device')).toBeTruthy();
    expect(cloud.getByText('Assistant')).toBeTruthy();
    // The section heading and the row that opens the profile page are both named Account.
    expect(cloud.getAllByText('Account').length).toBeGreaterThan(0);
    expect(cloud.getByText(PLAN_ROW)).toBeTruthy();
    expect(cloud.getByText('Connectors')).toBeTruthy();
  });

  it('switches the list between Local and Cloud once Cloud is unlocked', () => {
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    const screen = render(<SettingsTabScreen />);

    fireEvent.press(screen.getByTestId('chat.mode-toggle.cloud'));

    expect(useChatAppModeStore.getState().appMode).toBe('cloud');
    expect(screen.getAllByText('Account').length).toBeGreaterThan(0);
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('chat.mode-toggle.local'));

    expect(useChatAppModeStore.getState().appMode).toBe('local');
    expect(screen.queryByText('Account')).toBeNull();
  });

  it('sends a signed-out Cloud tap to sign-in and keeps the Local list', () => {
    const screen = render(<SettingsTabScreen />);

    fireEvent.press(screen.getByTestId('chat.mode-toggle.cloud'));

    expect(useChatAppModeStore.getState().appMode).toBe('local');
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(auth)/login',
      params: { [POST_AUTH_INTENT_PARAM]: CLOUD_CHAT_POST_AUTH_INTENT },
    });
    expect(screen.queryByText('Account')).toBeNull();
  });

  it('keeps Log Out in the Local list while Clerk still holds a session', () => {
    mockClerkState.user = { primaryEmailAddress: { emailAddress: 'owner@example.com' } };
    const { getByText, queryByText } = render(<SettingsTabScreen />);

    expect(queryByText('Account')).toBeNull();
    expect(getByText('Log out')).toBeTruthy();
  });

  it('opens Customize from the Cloud section', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useAuthStore.setState({ isClerkSignedIn: true });
    useWaitlistStore.setState({ cloudUnlocked: true });
    const { getByLabelText } = render(<SettingsTabScreen />);

    fireEvent.press(getByLabelText('Customize'));

    expect(mockPush).toHaveBeenCalledWith('/(app)/customize');
  });
});
